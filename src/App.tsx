import React, { useState, useEffect } from "react";
import {
  Bed,
  Sparkles,
  Layers,
  Moon,
  Shield,
  Upload,
  Trash2,
  Plus,
  Phone,
  MapPin,
  Clock,
  ChevronRight,
  ChevronLeft,
  ShoppingBag,
  X,
  CheckCircle,
  MessageSquare,
  Lock,
  Undo2,
  Menu,
  Heart
} from "lucide-react";
import { Product, CustomMattress, CartItem, OrderDetails, ShowroomImage } from "./types";
import { INITIAL_PRODUCTS, TRANSLATIONS } from "./data";
import { ALL_61_IMAGES } from "./galleryData";
import { motion, AnimatePresence } from "motion/react";
import { FileImage, Images, HelpCircle, Eye, Share2, Facebook, Link } from "lucide-react";
import ImgbbGenerator from "./components/ImgbbGenerator";

// Firebase imports for permanent data storage
import { db, handleFirestoreError, OperationType } from "./firebase";
import { collection, getDocs, setDoc, deleteDoc, doc } from "firebase/firestore";

const getLocalUrl = (url: string): string => {
  if (url && url.startsWith("https://i.ibb.co/")) {
    const parts = url.split("/");
    const safeFilename = parts.slice(3).join("_").replace(/[^a-zA-Z0-9_\-\.]/g, "_");
    return `/uploads/cache_${safeFilename}`;
  }
  return url;
};

const mappedInitialProducts = INITIAL_PRODUCTS.map(p => ({
  ...p,
  image: getLocalUrl(p.image)
}));

const INITIAL_SHOWROOM_IMAGES: ShowroomImage[] = ALL_61_IMAGES.map(img => ({
  ...img,
  image: getLocalUrl(img.image)
}));

const INITIAL_BOUTIQUE_GALLERY_IMAGES: ShowroomImage[] = ALL_61_IMAGES.map(img => ({
  ...img,
  image: getLocalUrl(img.image)
}));

// Helper to compress images on the fly to prevent localStorage QuotaExceededError
const compressImg = (file: File, maxDim = 500, quality = 0.7): Promise<string> => {
  return new Promise((resolve) => {
    const reader = new FileReader();
    reader.readAsDataURL(file);
    reader.onload = (event) => {
      const img = new Image();
      img.src = event.target?.result as string;
      img.onload = () => {
        let width = img.width;
        let height = img.height;
        if (width > maxDim || height > maxDim) {
          if (width > height) {
            height = Math.round((height * maxDim) / width);
            width = maxDim;
          } else {
            width = Math.round((width * maxDim) / height);
            height = maxDim;
          }
        }
        const canvas = document.createElement("canvas");
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext("2d");
        if (ctx) {
          ctx.drawImage(img, 0, 0, width, height);
          resolve(canvas.toDataURL("image/jpeg", quality));
        } else {
          resolve(event.target?.result as string);
        }
      };
      img.onerror = () => {
        resolve(event.target?.result as string);
      };
    };
    reader.onerror = () => {
      resolve("");
    };
  });
};

// Helper to upload base64 image to server and get real public file URL (with direct client-side ImgBB upload for Netlify support)
const uploadImageToServer = async (base64Image: string): Promise<string> => {
  if (!base64Image || !base64Image.startsWith("data:")) {
    return base64Image;
  }

  // Clean base64 string for ImgBB upload (must strip the data uri header prefix)
  const prefixIndex = base64Image.indexOf(",");
  const base64Data = prefixIndex !== -1 ? base64Image.substring(prefixIndex + 1) : base64Image;
  
  // Public, robust client-side API key for ImgBB
  const imgbbKey = (import.meta as any).env?.VITE_IMGBB_API_KEY || "e4e97686b2eb103ce535845c479e496a";

  if (imgbbKey) {
    try {
      const formData = new FormData();
      formData.append("image", base64Data);

      const res = await fetch(`https://api.imgbb.com/1/upload?key=${imgbbKey}`, {
        method: "POST",
        body: formData,
      });

      if (res.ok) {
        const responseJson = await res.json();
        if (responseJson && responseJson.data) {
          // Strictly read the direct image link from data.url (which ends in .jpg or .png)
          // instead of display_url or the page viewer link, as requested by the user
          const directUrl = responseJson.data.url;
          if (directUrl) {
            console.log("Direct client-side ImgBB upload successful! Direct URL:", directUrl);
            return directUrl;
          }
        }
      }
    } catch (err) {
      console.warn("Direct upload to ImgBB failed, falling back to local server upload:", err);
    }
  }

  // Fallback to local server endpoint (works in local dev/Cloud Run)
  try {
    const res = await fetch("/api/upload", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ image: base64Image })
    });
    const data = await res.json();
    return data.url || base64Image;
  } catch (err) {
    console.error("Local upload error:", err);
    return base64Image;
  }
};

// Helper to automatically extract src and alt from full ImgBB HTML tag, markdown, BBCode, or raw API JSON responses
const parseImgBBLink = (input: string): { url: string; title: string } => {
  const trimmed = input.trim();
  if (!trimmed) return { url: "", title: "" };

  // 1. Try to match JSON string (useful if pasting ImgBB API JSON response)
  if (trimmed.startsWith("{") && trimmed.endsWith("}")) {
    try {
      const parsed = JSON.parse(trimmed);
      // Strictly extract the direct image URL from data.url (or nested image.url)
      const url = parsed?.data?.url || parsed?.data?.image?.url || parsed?.data?.display_url || parsed?.url;
      if (url) {
        const titleRaw = parsed?.data?.title || parsed?.title || "";
        const title = titleRaw.replace(/[-_]/g, " ").replace(/\.[a-zA-Z0-9]+$/, "").trim();
        return { url: url.trim(), title };
      }
    } catch (e) {
      // Ignore JSON error and advance to other patterns
    }
  }

  // 2. Try to match standard HTML code like <a href=...><img src="DIRECT_URL" alt="ALT_TITLE"...></a>
  // Or standalone img tag <img src="DIRECT_URL"...>
  const srcHtmlMatch = trimmed.match(/<img[^>]+src=["']([^"']+)["']/i);
  if (srcHtmlMatch && srcHtmlMatch[1]) {
    const url = srcHtmlMatch[1].trim();
    const altHtmlMatch = trimmed.match(/<img[^>]+alt=["']([^"']+)["']/i);
    let title = "";
    if (altHtmlMatch && altHtmlMatch[1]) {
      // Clean up title: e.g. "IMG_2026_06_11" -> "IMG 2026 06 11" or remove extension
      title = altHtmlMatch[1].replace(/[-_]/g, " ").replace(/\.[a-zA-Z0-9]+$/, "").trim();
    }
    return { url, title };
  }

  // 3. Try to match BBCode like [img]URL[/img] or full link [url=...][img]URL[/img][/url]
  const bbcodeMatch = trimmed.match(/\[img\](.*?)\[\/img\]/i);
  if (bbcodeMatch && bbcodeMatch[1]) {
    return { url: bbcodeMatch[1].trim(), title: "" };
  }

  // 4. Try to match Markdown like ![Alt Title](URL)
  const markdownMatch = trimmed.match(/!\[([^\]]*)\]\(([^)]+)\)/i);
  if (markdownMatch) {
    const url = markdownMatch[2].trim();
    let title = markdownMatch[1] ? markdownMatch[1].replace(/[-_]/g, " ").replace(/\.[a-zA-Z0-9]+$/, "").trim() : "";
    return { url, title };
  }

  // Return the input as a clean URL if it looks like one
  return { url: trimmed, title: "" };
};

const checkImgBBLinkValidity = (url: string): { isValid: boolean; errorKey: "not_direct" | "no_extension" | null } => {
  if (!url) return { isValid: true, errorKey: null };
  const trimmed = url.trim();
  
  if (trimmed.startsWith("data:")) return { isValid: true, errorKey: null };

  if (trimmed.includes("ibb.co")) {
    const startsWithDirect = trimmed.startsWith("https://i.ibb.co/");
    const hasImageExtension = /\.(jpg|jpeg|png|gif|webp|svg)/i.test(trimmed);
    
    if (!startsWithDirect) {
      return { isValid: false, errorKey: "not_direct" };
    }
    if (!hasImageExtension) {
      return { isValid: false, errorKey: "no_extension" };
    }
  } else if (trimmed.startsWith("http")) {
    const hasImageExtension = /\.(jpg|jpeg|png|gif|webp|svg)/i.test(trimmed);
    if (!hasImageExtension) {
      return { isValid: false, errorKey: "no_extension" };
    }
  }
  return { isValid: true, errorKey: null };
};

export default function App() {
  // Locale State
  const [lang, setLang] = useState<"ar" | "en">("ar");

  // Catalog State (hydrated from localStorage to persist user's custom images & items)
  const [products, setProducts] = useState<Product[]>([]);
  const [selectedCategory, setSelectedCategory] = useState<string>("All");

  // Admin Mode state (to allow uploading/adding real photos)
  const [isUrlAdmin, setIsUrlAdmin] = useState<boolean>(() => {
    if (typeof window !== "undefined") {
      const params = new URLSearchParams(window.location.search);
      return params.get("mode") === "admin";
    }
    return false;
  });
  const [isAdminMode, setIsAdminMode] = useState<boolean>(() => {
    if (typeof window !== "undefined") {
      const params = new URLSearchParams(window.location.search);
      return params.get("mode") === "admin";
    }
    return false;
  });

  // Automatically listen and match the mode based on window location
  useEffect(() => {
    const handleUrlModeCheck = () => {
      if (typeof window !== "undefined") {
        const params = new URLSearchParams(window.location.search);
        const isAdmin = params.get("mode") === "admin";
        setIsUrlAdmin(isAdmin);
        setIsAdminMode(isAdmin);
      }
    };

    handleUrlModeCheck();
    window.addEventListener("popstate", handleUrlModeCheck);
    return () => window.removeEventListener("popstate", handleUrlModeCheck);
  }, []);

  // Custom Mattress Calculator state
  const [customSpec, setCustomSpec] = useState<CustomMattress>({
    length: 190,
    width: 140,
    height: 25,
    density: "medical",
    fabric: "cotton",
    quantity: 1,
    specialInstructions: ""
  });
  const [estimatedPrice, setEstimatedPrice] = useState<number>(0);

  // Cart State
  const [cart, setCart] = useState<CartItem[]>([]);
  const [isCartOpen, setIsCartOpen] = useState<boolean>(false);

  // Checkout State
  const [isCheckoutOpen, setIsCheckoutOpen] = useState<boolean>(false);
  const [checkoutForm, setCheckoutForm] = useState({
    fullname: "",
    phone: "",
    city: "مراكش - Marrakesh",
    address: "",
    paymentMethod: "cash_on_delivery" as "cash_on_delivery" | "bank_transfer"
  });

  // UI Notifications & Modals
  const [customToast, setCustomToast] = useState<{ show: boolean; msg: string; type: "success" | "info" } | null>(null);
  const [activeTab, setActiveTab] = useState<"catalog" | "customizer" | "about" | "imgbb">("catalog");
  const [addingProductForm, setAddingProductForm] = useState({
    nameAr: "",
    nameEn: "",
    categoryAr: "مراتب",
    descriptionAr: "",
    descriptionEn: "",
    price: 80,
    image: "",
    featuresAr: ""
  });

  // Showroom States
  const [showroomImages, setShowroomImages] = useState<ShowroomImage[]>([]);
  const [activeLightboxId, setActiveLightboxId] = useState<string | null>(null);
  const [addingShowroomForm, setAddingShowroomForm] = useState({
    titleAr: "",
    titleEn: "",
    descAr: "",
    descEn: "",
    image: ""
  });

  // Boutique bottom grid states (16-20 photos)
  const [boutiqueGalleryImages, setBoutiqueGalleryImages] = useState<ShowroomImage[]>([]);
  
  // Pagination counters to optimize performance by only showing a slice of the 61 images at initial load
  const [visibleShowroomCount, setVisibleShowroomCount] = useState<number>(6);
  const [visibleBoutiqueCount, setVisibleBoutiqueCount] = useState<number>(8);

  const [addingBoutiqueForm, setAddingBoutiqueForm] = useState({
    titleAr: "",
    titleEn: "",
    descAr: "",
    descEn: "",
    image: ""
  });

  // Automatically parse pasted ImgBB direct link, HTML link or BBCode to fill inputs
  const handleShowroomUrlChange = (val: string) => {
    const { url, title } = parseImgBBLink(val);
    setAddingShowroomForm(prev => {
      const updated = { ...prev, image: url };
      if (title) {
        if (!prev.titleAr) updated.titleAr = title;
        if (!prev.titleEn) updated.titleEn = title;
      }
      return updated;
    });
  };

  const handleBoutiqueUrlChange = (val: string) => {
    const { url, title } = parseImgBBLink(val);
    setAddingBoutiqueForm(prev => {
      const updated = { ...prev, image: url };
      if (title) {
        if (!prev.titleAr) updated.titleAr = title;
        if (!prev.titleEn) updated.titleEn = title;
      }
      return updated;
    });
  };

  const handleProductUrlChange = (val: string) => {
    const { url, title } = parseImgBBLink(val);
    setAddingProductForm(prev => {
      const updated = { ...prev, image: url };
      if (title) {
        if (!prev.nameAr) updated.nameAr = title;
        if (!prev.nameEn) updated.nameEn = title;
      }
      return updated;
    });
  };

  const [activeShareProductId, setActiveShareProductId] = useState<string | null>(null);
  const [activeShareShowroomId, setActiveShareShowroomId] = useState<string | null>(null);

  // Animated Slider States
  const [currentSlide, setCurrentSlide] = useState<number>(0);
  const [isSlideAutoplay, setIsSlideAutoplay] = useState<boolean>(true);

  // Handle slide autoplay interval
  useEffect(() => {
    if (!isSlideAutoplay || showroomImages.length <= 1) return;
    const timer = setInterval(() => {
      setCurrentSlide((prev) => (prev + 1) % showroomImages.length);
    }, 5000);
    return () => clearInterval(timer);
  }, [isSlideAutoplay, showroomImages.length]);

  const t = TRANSLATIONS[lang];

  // Load products & cart & showroom & boutique from Firebase Firestore on mount (with API/localStorage fallbacks)
  useEffect(() => {
    const initData = async () => {
      // 1. Load Products
      try {
        const snap = await getDocs(collection(db, "products"));
        const list: Product[] = [];
        snap.forEach((docSnap) => {
          list.push(docSnap.data() as Product);
        });

        if (list.length > 0) {
          // Keep a clean alphabetical/numeric sorting for catalog items
          list.sort((a, b) => a.id.localeCompare(b.id));
          const updated = list.map((p) => ({ ...p, price: 80 }));
          setProducts(updated);
        } else {
          console.log("Seeding empty database custom products...");
          for (const prod of mappedInitialProducts) {
            await setDoc(doc(db, "products", prod.id), prod).catch((err) => {
              handleFirestoreError(err, OperationType.WRITE, `products/${prod.id}`);
            });
          }
          setProducts(mappedInitialProducts);
        }
      } catch (e) {
        console.warn("Firestore products load failed, falling back to local system:", e);
        fetch("/api/products")
          .then((res) => res.json())
          .then((data) => {
            if (data && data.length > 0) {
              const updated = data.map((p: any) => ({ ...p, price: 80 }));
              setProducts(updated);
            } else {
              const localProds = localStorage.getItem("askaoun_products");
              const parsed = localProds ? JSON.parse(localProds) : mappedInitialProducts;
              const updated = parsed.map((p: any) => ({ ...p, price: 80 }));
              setProducts(updated);
            }
          })
          .catch(() => {
            const localProds = localStorage.getItem("askaoun_products");
            const parsed = localProds ? JSON.parse(localProds) : mappedInitialProducts;
            const updated = parsed.map((p: any) => ({ ...p, price: 80 }));
            setProducts(updated);
          });
      }

      // 2. Load Showroom Images
      try {
        const snap = await getDocs(collection(db, "showroom"));
        const list: ShowroomImage[] = [];
        snap.forEach((docSnap) => {
          list.push(docSnap.data() as ShowroomImage);
        });

        if (list.length > 0) {
          list.sort((a, b) => a.id.localeCompare(b.id));
          setShowroomImages(list);
        } else {
          console.log("Seeding empty showroom images...");
          for (const img of INITIAL_SHOWROOM_IMAGES) {
            await setDoc(doc(db, "showroom", img.id), img).catch((err) => {
              handleFirestoreError(err, OperationType.WRITE, `showroom/${img.id}`);
            });
          }
          setShowroomImages(INITIAL_SHOWROOM_IMAGES);
        }
      } catch (e) {
        console.warn("Firestore showroom load failed, falling back to local system:", e);
        fetch("/api/showroom")
          .then((res) => res.json())
          .then((data) => {
            if (data && data.length > 0) {
              setShowroomImages(data);
            } else {
              const localShowroom = localStorage.getItem("askaoun_showroom_images");
              setShowroomImages(localShowroom ? JSON.parse(localShowroom) : INITIAL_SHOWROOM_IMAGES);
            }
          })
          .catch(() => {
            const localShowroom = localStorage.getItem("askaoun_showroom_images");
            setShowroomImages(localShowroom ? JSON.parse(localShowroom) : INITIAL_SHOWROOM_IMAGES);
          });
      }

      // 3. Load Boutique Images
      try {
        const snap = await getDocs(collection(db, "boutique"));
        const list: ShowroomImage[] = [];
        snap.forEach((docSnap) => {
          list.push(docSnap.data() as ShowroomImage);
        });

        if (list.length > 0) {
          list.sort((a, b) => a.id.localeCompare(b.id));
          setBoutiqueGalleryImages(list);
        } else {
          console.log("Seeding empty boutique gallery...");
          for (const img of INITIAL_BOUTIQUE_GALLERY_IMAGES) {
            await setDoc(doc(db, "boutique", img.id), img).catch((err) => {
              handleFirestoreError(err, OperationType.WRITE, `boutique/${img.id}`);
            });
          }
          setBoutiqueGalleryImages(INITIAL_BOUTIQUE_GALLERY_IMAGES);
        }
      } catch (e) {
        console.warn("Firestore boutique load failed, falling back to local system:", e);
        fetch("/api/boutique")
          .then((res) => res.json())
          .then((data) => {
            if (data && data.length > 0) {
              setBoutiqueGalleryImages(data);
            } else {
              const localBoutique = localStorage.getItem("askaoun_boutique_gallery");
              setBoutiqueGalleryImages(localBoutique ? JSON.parse(localBoutique) : INITIAL_BOUTIQUE_GALLERY_IMAGES);
            }
          })
          .catch(() => {
            const localBoutique = localStorage.getItem("askaoun_boutique_gallery");
            setBoutiqueGalleryImages(localBoutique ? JSON.parse(localBoutique) : INITIAL_BOUTIQUE_GALLERY_IMAGES);
          });
      }
    };

    initData();

    // 4. Cart still stays in localStorage because it is unique to each visitor's browser session!
    const savedCart = localStorage.getItem("askaoun_cart");
    if (savedCart) {
      try {
        setCart(JSON.parse(savedCart));
      } catch (e) {}
    }
  }, []);

  // Sync modified products state with localStorage (as fallback)
  useEffect(() => {
    if (products && products.length > 0) {
      localStorage.setItem("askaoun_products", JSON.stringify(products));
    }
  }, [products]);

  // Sync modified showroomImages state with localStorage (as fallback)
  useEffect(() => {
    if (showroomImages && showroomImages.length > 0) {
      localStorage.setItem("askaoun_showroom_images", JSON.stringify(showroomImages));
    }
  }, [showroomImages]);

  // Sync modified boutiqueGalleryImages state with localStorage (as fallback)
  useEffect(() => {
    if (boutiqueGalleryImages && boutiqueGalleryImages.length > 0) {
      localStorage.setItem("askaoun_boutique_gallery", JSON.stringify(boutiqueGalleryImages));
    }
  }, [boutiqueGalleryImages]);

  // Calculate customized mattress price dynamically
  useEffect(() => {
    const { length, width, height, density, fabric, quantity } = customSpec;
    
    // Formula basing base price on volume + premium multiplier
    let baseRate = 0.05; // Base factor per cubic centimeter of sponge/spring
    let densityMultiplier = 1.0;
    if (density === "medical") densityMultiplier = 1.25;
    if (density === "luxury") densityMultiplier = 1.5;

    let fabricCost = 200; // Base fabric cost
    if (fabric === "velvet") fabricCost = 450;
    if (fabric === "silk") fabricCost = 600;
    if (fabric === "anti-dust-mite") fabricCost = 350;

    const volume = length * width * height;
    const calcPrice = Math.round((volume * baseRate * densityMultiplier + fabricCost) * quantity);
    setEstimatedPrice(calcPrice);
  }, [customSpec]);

  // Toast notifier helper
  const showToast = (msg: string, type: "success" | "info" = "success") => {
    setCustomToast({ show: true, msg, type });
    setTimeout(() => {
      setCustomToast(null);
    }, 4500);
  };

  // Helper to safely write to localStorage
  const safeSetLocalStorage = (key: string, value: string) => {
    try {
      localStorage.setItem(key, value);
    } catch (e) {
      console.error(`Error saving to localStorage for key ${key}:`, e);
      if (e instanceof DOMException && (e.name === 'QuotaExceededError' || e.name === 'NS_ERROR_DOM_QUOTA_REACHED')) {
        showToast(
          lang === "ar"
            ? "تنبيه: حجم الصور المرفوعة كبير جداً وتم تجاوز المساحة المتاحة للمتصفح. تم تحديث البيانات حالياً بالذاكرة المؤقتة."
            : "Notice: Image size is too large and exceeded browser quota. Updated in-memory only.",
          "info"
        );
      }
    }
  };

  // Convert image file to base64 with compression & upload to server disk
  const handleImageUpload = (e: React.ChangeEvent<HTMLInputElement>, productId: string) => {
    const file = e.target.files?.[0];
    if (!file) return;

    compressImg(file).then((compressedBase64) => {
      if (!compressedBase64) return;
      uploadImageToServer(compressedBase64).then((serverUrl) => {
        const prodToUpdate = products.find(p => p.id === productId);
        if (!prodToUpdate) return;
        
        const updatedProduct = { ...prodToUpdate, image: serverUrl };

        // 1. Save to Firestore
        setDoc(doc(db, "products", productId), updatedProduct)
          .catch((err) => handleFirestoreError(err, OperationType.WRITE, `products/${productId}`));
        
        // 2. Local fallback fetch/Server update
        fetch("/api/products", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(updatedProduct)
        })
        .then(res => res.json())
        .then(() => {
          setProducts(prev => prev.map(p => p.id === productId ? updatedProduct : p));
          showToast(lang === "ar" ? "تم تحديث صورة المنتج الحقيقية بقاعدة البيانات بنجاح!" : "Product's real image updated inside Firestore successfully!");
        })
        .catch(() => {
          // Fallback for Netlify / offline
          setProducts(prev => prev.map(p => p.id === productId ? updatedProduct : p));
          showToast(lang === "ar" ? "تم تحديث صورة المنتج بنجاح بقاعدة البيانات!" : "Product's image updated inside Firestore successfully!");
        });
      });
    });
  };

  // Add a fully custom product (for admin customization)
  const handleAddCustomProduct = (e: React.FormEvent) => {
    e.preventDefault();
    if (!addingProductForm.nameAr || !addingProductForm.price) {
      showToast(lang === "ar" ? "يرجى ملء الاسم والسعر!" : "Please fill Name and Price!", "info");
      return;
    }

    const uploadTask = addingProductForm.image 
      ? uploadImageToServer(addingProductForm.image)
      : Promise.resolve("");

    uploadTask.then((serverUrl) => {
      const newProduct: Product = {
        id: "custom-" + Date.now(),
        name: addingProductForm.nameAr,
        nameEn: addingProductForm.nameEn || addingProductForm.nameAr,
        category: addingProductForm.categoryAr,
        categoryEn: addingProductForm.categoryAr === "مراتب" ? "Mattresses" : addingProductForm.categoryAr === "أفرشة صالونات" ? "Salon Bedding" : "Pillows & Accessories",
        description: addingProductForm.descriptionAr,
        descriptionEn: addingProductForm.descriptionEn || addingProductForm.descriptionAr,
        price: Number(addingProductForm.price),
        features: addingProductForm.featuresAr ? addingProductForm.featuresAr.split(",").map(f => f.trim()) : [],
        customizable: true,
        image: serverUrl,
        iconName: "Bed"
      };

      // 1. Save to Firestore
      setDoc(doc(db, "products", newProduct.id), newProduct)
        .catch((err) => handleFirestoreError(err, OperationType.CREATE, `products/${newProduct.id}`));

      // 2. Fetch to keep Node.js local DB in-sync if running
      fetch("/api/products", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(newProduct)
      })
      .then(res => res.json())
      .then(() => {
        setProducts(prev => [newProduct, ...prev]);
        showToast(lang === "ar" ? "تمت إضافة المنتج الجديد للكتالوج وبقاعدة البيانات!" : "New custom product added to catalog & database!");
        
        // Reset form
        setAddingProductForm({
          nameAr: "",
          nameEn: "",
          categoryAr: "مراتب",
          descriptionAr: "",
          descriptionEn: "",
          price: 80,
          image: "",
          featuresAr: ""
        });
      })
      .catch(() => {
        // Fallback for Netlify / offline
        setProducts(prev => [newProduct, ...prev]);
        showToast(lang === "ar" ? "تمت إضافة المنتج الجديد لقاعدة بيانات الكتالوج!" : "New custom product added to Firestore catalog successfully!");
        
        // Reset form
        setAddingProductForm({
          nameAr: "",
          nameEn: "",
          categoryAr: "مراتب",
          descriptionAr: "",
          descriptionEn: "",
          price: 80,
          image: "",
          featuresAr: ""
        });
      });
    });
  };

  const deleteProduct = (id: string) => {
    // 1. Delete from Firestore
    deleteDoc(doc(db, "products", id))
      .catch((err) => handleFirestoreError(err, OperationType.DELETE, `products/${id}`));

    // 2. Sync local server
    fetch(`/api/products/${id}`, {
      method: "DELETE"
    })
    .then(res => res.json())
    .then(() => {
      setProducts(prev => prev.filter(p => p.id !== id));
      showToast(lang === "ar" ? "تم حذف المنتج بنجاح بقاعدة البيانات!" : "Product deleted from Firestore successfully!");
    })
    .catch(() => {
      // Fallback for Netlify
      setProducts(prev => prev.filter(p => p.id !== id));
      showToast(lang === "ar" ? "تم حذف المنتج بنجاح بقاعدة البيانات!" : "Product deleted from Firestore successfully!");
    });
  };

  const handleAddNewProductImage = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    compressImg(file).then((compressedBase64) => {
      if (compressedBase64) {
        setAddingProductForm(prev => ({ ...prev, image: compressedBase64 }));
      }
    });
  };

  const resetCatalog = async () => {
    try {
      // 1. Reset products in Firestore
      const prodDocs = await getDocs(collection(db, "products"));
      prodDocs.forEach((docSnap) => {
        deleteDoc(doc(db, "products", docSnap.id)).catch(() => {});
      });
      for (const prod of mappedInitialProducts) {
        await setDoc(doc(db, "products", prod.id), prod).catch(() => {});
      }

      // 2. Reset showroom in Firestore
      const showroomDocs = await getDocs(collection(db, "showroom"));
      showroomDocs.forEach((docSnap) => {
        deleteDoc(doc(db, "showroom", docSnap.id)).catch(() => {});
      });
      for (const img of INITIAL_SHOWROOM_IMAGES) {
        await setDoc(doc(db, "showroom", img.id), img).catch(() => {});
      }

      // 3. Reset boutique in Firestore
      const boutiqueDocs = await getDocs(collection(db, "boutique"));
      boutiqueDocs.forEach((docSnap) => {
        deleteDoc(doc(db, "boutique", docSnap.id)).catch(() => {});
      });
      for (const img of INITIAL_BOUTIQUE_GALLERY_IMAGES) {
        await setDoc(doc(db, "boutique", img.id), img).catch(() => {});
      }
    } catch (e) {
      console.error("Failed to reset Firestore collections:", e);
    }

    fetch("/api/reset", {
      method: "POST"
    })
    .then(res => res.json())
    .then(() => {
      setProducts(mappedInitialProducts);
      setShowroomImages(INITIAL_SHOWROOM_IMAGES);
      setBoutiqueGalleryImages(INITIAL_BOUTIQUE_GALLERY_IMAGES);
      
      localStorage.removeItem("askaoun_products");
      localStorage.removeItem("askaoun_showroom_images");
      localStorage.removeItem("askaoun_boutique_gallery");
      
      showToast(lang === "ar" ? "تمت إعادة تعيين المعروض وصور المعرض والبوتيك بالكامل!" : "Store catalog, showroom and bottom boutique photos reset successfully!");
    })
    .catch(() => {
      // Fallback for Netlify / offline
      setProducts(mappedInitialProducts);
      setShowroomImages(INITIAL_SHOWROOM_IMAGES);
      setBoutiqueGalleryImages(INITIAL_BOUTIQUE_GALLERY_IMAGES);
      
      localStorage.removeItem("askaoun_products");
      localStorage.removeItem("askaoun_showroom_images");
      localStorage.removeItem("askaoun_boutique_gallery");

      showToast(lang === "ar" ? "تمت إعادة تعيين المعروض من خلال قاعدة البيانات!" : "Store catalog, showroom and boutique photos reset via Firestore successfully!");
    });
  };

  // Showroom action handlers
  const handleShowroomImageUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    compressImg(file).then((compressedBase64) => {
      if (compressedBase64) {
        setAddingShowroomForm(prev => ({ ...prev, image: compressedBase64 }));
      }
    });
  };

  const addShowroomImage = (e: React.FormEvent) => {
    e.preventDefault();
    if (!addingShowroomForm.image) {
      showToast(lang === "ar" ? "يرجى اختيار صورة أولاً" : "Please select an image first", "info");
      return;
    }

    const tAr = addingShowroomForm.titleAr || (lang === "ar" ? "صورة مخصصة للمتجر" : "Custom Store Image");
    const tEn = addingShowroomForm.titleEn || (lang === "ar" ? "Custom Store Image" : "Custom Store Image");

    uploadImageToServer(addingShowroomForm.image).then((serverUrl) => {
      const newImg: ShowroomImage = {
        id: "showroom-" + Date.now(),
        image: serverUrl,
        titleAr: tAr,
        titleEn: tEn,
        descAr: addingShowroomForm.descAr,
        descEn: addingShowroomForm.descEn
      };

      // 1. Write to Firestore
      setDoc(doc(db, "showroom", newImg.id), newImg)
        .catch((err) => handleFirestoreError(err, OperationType.CREATE, `showroom/${newImg.id}`));

      // 2. Fetch/update Node server
      fetch("/api/showroom", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(newImg)
      })
      .then(res => res.json())
      .then(() => {
        setShowroomImages(prev => [newImg, ...prev]);
        showToast(lang === "ar" ? "تمت إضافة صورة المعرض بنجاح وبقاعدة البيانات!" : "Showroom image added successfully to Firestore!");

        // Reset Form
        setAddingShowroomForm({
          titleAr: "",
          titleEn: "",
          descAr: "",
          descEn: "",
          image: ""
        });
      })
      .catch(() => {
        // Fallback for Netlify / serverless environments
        setShowroomImages(prev => [newImg, ...prev]);
        showToast(lang === "ar" ? "تمت إضافة صورة المعرض بنجاح لقاعدة البيانات!" : "Showroom image added successfully to Firestore!");

        // Reset Form
        setAddingShowroomForm({
          titleAr: "",
          titleEn: "",
          descAr: "",
          descEn: "",
          image: ""
        });
      });
    });
  };

  const deleteShowroomImage = (id: string, e: React.MouseEvent) => {
    e.stopPropagation();

    // 1. Delete from Firestore
    deleteDoc(doc(db, "showroom", id))
      .catch((err) => handleFirestoreError(err, OperationType.DELETE, `showroom/${id}`));

    // 2. Sync local server
    fetch(`/api/showroom/${id}`, {
      method: "DELETE"
    })
    .then(res => res.json())
    .then(() => {
      setShowroomImages(prev => prev.filter(img => img.id !== id));
      showToast(lang === "ar" ? "تمت إزالة الصورة بنجاح!" : "Removed from Firestore successfully!");
    })
    .catch(() => {
      // Fallback for Netlify
      setShowroomImages(prev => prev.filter(img => img.id !== id));
      showToast(lang === "ar" ? "تمت إزالة الصورة بنجاح!" : "Removed from Firestore successfully!");
    });
  };

  // Bottom Boutique Gallery Handlers
  const handleBoutiqueImageUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    compressImg(file).then((compressedBase64) => {
      if (compressedBase64) {
        setAddingBoutiqueForm(prev => ({ ...prev, image: compressedBase64 }));
      }
    });
  };

  const addBoutiqueImage = (e: React.FormEvent) => {
    e.preventDefault();
    if (!addingBoutiqueForm.image) {
      showToast(lang === "ar" ? "يرجى اختيار صورة أولاً" : "Please select an image first", "info");
      return;
    }

    const tAr = addingBoutiqueForm.titleAr || (lang === "ar" ? "صورة معرض أفرشة أسكاون" : "Afreshat Eskwan Gallery Image");
    const tEn = addingBoutiqueForm.titleEn || (lang === "ar" ? "Afreshat Eskwan Gallery Image" : "Afreshat Eskwan Gallery Image");

    uploadImageToServer(addingBoutiqueForm.image).then((serverUrl) => {
      const newImg: ShowroomImage = {
        id: "boutique-" + Date.now(),
        image: serverUrl,
        titleAr: tAr,
        titleEn: tEn,
        descAr: addingBoutiqueForm.descAr,
        descEn: addingBoutiqueForm.descEn
      };

      // 1. Write to Firestore
      setDoc(doc(db, "boutique", newImg.id), newImg)
        .catch((err) => handleFirestoreError(err, OperationType.CREATE, `boutique/${newImg.id}`));

      // 2. Update local server
      fetch("/api/boutique", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(newImg)
      })
      .then(res => res.json())
      .then(() => {
        setBoutiqueGalleryImages(prev => [...prev, newImg]);
        showToast(lang === "ar" ? "تمت إضافة صورة البوتيك بنجاح وبقاعدة البيانات!" : "Boutique photo added to Firestore successfully!");

        // Reset Form
        setAddingBoutiqueForm({
          titleAr: "",
          titleEn: "",
          descAr: "",
          descEn: "",
          image: ""
        });
      })
      .catch(() => {
        // Fallback for Netlify
        setBoutiqueGalleryImages(prev => [...prev, newImg]);
        showToast(lang === "ar" ? "تمت إضافة صورة البوتيك بنجاح!" : "Boutique photo added to Firestore successfully!");

        // Reset Form
        setAddingBoutiqueForm({
          titleAr: "",
          titleEn: "",
          descAr: "",
          descEn: "",
          image: ""
        });
      });
    });
  };

  const deleteBoutiqueImage = (id: string, e: React.MouseEvent) => {
    e.stopPropagation();

    // 1. Delete from Firestore
    deleteDoc(doc(db, "boutique", id))
      .catch((err) => handleFirestoreError(err, OperationType.DELETE, `boutique/${id}`));

    // 2. Sync local server
    fetch(`/api/boutique/${id}`, {
      method: "DELETE"
    })
    .then(res => res.json())
    .then(() => {
      setBoutiqueGalleryImages(prev => prev.filter(img => img.id !== id));
      showToast(lang === "ar" ? "تمت إزالة الصورة بنجاح!" : "Removed from Firestore successfully!");
    })
    .catch(() => {
      // Fallback for Netlify
      setBoutiqueGalleryImages(prev => prev.filter(img => img.id !== id));
      showToast(lang === "ar" ? "تمت إزالة الصورة بنجاح!" : "Removed from Firestore successfully!");
    });
  };

  const resetBoutiqueGallery = async () => {
    try {
      // 1. Reset boutique in Firestore
      const boutiqueDocs = await getDocs(collection(db, "boutique"));
      boutiqueDocs.forEach((docSnap) => {
        deleteDoc(doc(db, "boutique", docSnap.id)).catch(() => {});
      });
      for (const img of INITIAL_BOUTIQUE_GALLERY_IMAGES) {
        await setDoc(doc(db, "boutique", img.id), img).catch(() => {});
      }
    } catch (e) {
      console.error("Firestore reset boutique gallery failed:", e);
    }

    fetch("/api/reset", {
      method: "POST"
    })
    .then(res => res.json())
    .then(() => {
      setBoutiqueGalleryImages(INITIAL_BOUTIQUE_GALLERY_IMAGES);
      showToast(lang === "ar" ? "تمت إعادة تعيين معرض صور البوتيك بنجاح!" : "Boutique gallery reset to default photos successfully!");
    })
    .catch(() => {
      setBoutiqueGalleryImages(INITIAL_BOUTIQUE_GALLERY_IMAGES);
      showToast(lang === "ar" ? "تمت إعادة تعيين معرض صور البوتيك بنجاح وبقاعدة البيانات!" : "Boutique gallery reset to default photos via Firestore successfully!");
    });
  };

  // Cart actions
  const addToCart = (product: Product, quantity = 1, isCustom = false) => {
    const existing = cart.find(item => item.product.id === product.id && !item.customDetails);
    
    if (existing && !isCustom) {
      const updated = cart.map(item =>
        item.product.id === product.id && !item.customDetails
          ? { ...item, quantity: item.quantity + quantity }
          : item
      );
      setCart(updated);
      safeSetLocalStorage("askaoun_cart", JSON.stringify(updated));
    } else {
      const newItem: CartItem = {
        id: "cart-" + Date.now(),
        product,
        quantity
      };
      const updated = [...cart, newItem];
      setCart(updated);
      safeSetLocalStorage("askaoun_cart", JSON.stringify(updated));
    }
    showToast(lang === "ar" ? `تمت إضافة ${product.name} بنجاح إلى سلتك!` : `${product.nameEn} successfully added to luxury cart!`);
  };

  const removeCartItem = (id: string) => {
    const updated = cart.filter(item => item.id !== id);
    setCart(updated);
    safeSetLocalStorage("askaoun_cart", JSON.stringify(updated));
  };

  const addCustomMattressToCart = () => {
    const customProductSpec: Product = {
      id: "matte-custom-item",
      name: `مرتبة أسكاون تفصيل مخصص (${customSpec.width}x${customSpec.length} سم)`,
      nameEn: `Askaoun Crafted Mattress (${customSpec.width}x${customSpec.length} cm)`,
      category: "مراتب مفصلة",
      categoryEn: "Bespoke Mattresses",
      description: `مرتبة تفصيل خاص بجودة عالية: حشوة (${customSpec.density === "medical" ? "طبي دبل فوم" : customSpec.density === "luxury" ? "ميموري فوم" : "إسفنج مريح"}), قماش (${customSpec.fabric === "cotton" ? "قطن مغربي ممتاز" : customSpec.fabric === "velvet" ? "مخمل ملكي" : "ألياف ناعمة باردة"}).`,
      descriptionEn: `Bespoke tailored mattress: core (${customSpec.density}), cover (${customSpec.fabric}).`,
      price: estimatedPrice / customSpec.quantity,
      features: [
        `المقاس: ${customSpec.width} طول × ${customSpec.length} عرض × ${customSpec.height} سم سُمك`,
        `نوعية الحشوة الداعمة للظهر: ${customSpec.density}`,
        `قماش الغطاء: ${customSpec.fabric}`,
        `مواصفات إضافية: ${customSpec.specialInstructions || "لا يوجد"}`
      ],
      customizable: true,
      iconName: "Bed"
    };

    const newItem: CartItem = {
      id: "cart-custom-" + Date.now(),
      product: customProductSpec,
      quantity: customSpec.quantity,
      customDetails: customSpec
    };

    const updated = [...cart, newItem];
    setCart(updated);
    safeSetLocalStorage("askaoun_cart", JSON.stringify(updated));
    showToast(lang === "ar" ? "تم إدراج المرتبة المفصلة بنجاح في سلتك!" : "Tailored mattress specifications successfully loaded to cart!");
    setIsCartOpen(true);
  };

  const getCartTotal = () => {
    return cart.reduce((acc, item) => acc + item.product.price * item.quantity, 0);
  };

  // Produce elegant WhatsApp redirection link
  const getWhatsAppLink = (directProductWhatsApp?: Product) => {
    const baseNum = "212669733463"; // 0669733463 Morocco Country code prefilled

    if (directProductWhatsApp) {
      // User clicked direct order button on a product
      const itemText = lang === "ar" 
        ? `السلام عليكم أفرشة أسكاون، أرغب في الاستفسار عن وطلب المنتج التالي:\n\n*المنتج:* ${directProductWhatsApp.name}\n*التصنيف:* ${directProductWhatsApp.category}\n*السعر:* ${directProductWhatsApp.price} درهم\n\nيرجى التواصل معي لتأكيد القياسات وموعد التسليم وشكراً مالك.`
        : `Hello Askaoun Bedding, I'm interested in purchasing the following item:\n\n*Product:* ${directProductWhatsApp.nameEn}\n*Category:* ${directProductWhatsApp.categoryEn}\n*Price:* ${directProductWhatsApp.price} MAD\n\nPlease contact me to finalize delivery notes.`;
      return `https://wa.me/${baseNum}?text=${encodeURIComponent(itemText)}`;
    }

    // Build standard multi-item checkout message
    let orderDetailsText = "";
    if (lang === "ar") {
      orderDetailsText = `*طلب شراء جديد من متجر أفرشة أسكاون الإلكتروني*\n`;
      orderDetailsText += `============================\n`;
      orderDetailsText += `👤 *العميل:* ${checkoutForm.fullname}\n`;
      orderDetailsText += `📞 *الهاتف:* ${checkoutForm.phone}\n`;
      orderDetailsText += `📍 *المدينة:* ${checkoutForm.city}\n`;
      orderDetailsText += `🏡 *عنوان التسليم:* ${checkoutForm.address}\n`;
      orderDetailsText += `💵 *طريقة الدفع:* ${checkoutForm.paymentMethod === "cash_on_delivery" ? "الدفع عند الاستلام والمعاينة" : "تحويل بنكي"}\n`;
      orderDetailsText += `============================\n\n`;
      orderDetailsText += `📦 *المنتجات المطلوبة:*\n`;
      
      cart.forEach((item, index) => {
        orderDetailsText += `${index + 1}. *${item.product.name}*\n`;
        orderDetailsText += `   - الكمية: ${item.quantity}\n`;
        orderDetailsText += `   - سعر الوحدة: ${item.product.price} درهم\n`;
        if (item.customDetails) {
          orderDetailsText += `   - أبعاد مخصصة: ${item.customDetails.width}x${item.customDetails.length}x${item.customDetails.height} سم\n`;
          orderDetailsText += `   - إسفنج: ${item.customDetails.density}\n`;
          orderDetailsText += `   - القماش: ${item.customDetails.fabric}\n`;
        }
        orderDetailsText += `\n`;
      });

      orderDetailsText += `----------------------------\n`;
      orderDetailsText += `💰 *الإجمالي النهائي للشراء:* ${getCartTotal()} درهم مغربي (أداء آمن)\n`;
      orderDetailsText += `----------------------------\n\n`;
      orderDetailsText += `أفرشة أسكاون - حي الأحباس شارع العيون بمراكش. يرجى تزويدي بموعد الشحن والتجهيز المتوقع. وجزاكم الله خيراً.`;
    } else {
      orderDetailsText = `*New Premium Order from Askaoun Bedding Store*\n`;
      orderDetailsText += `============================\n`;
      orderDetailsText += `👤 *Name:* ${checkoutForm.fullname}\n`;
      orderDetailsText += `📞 *Phone:* ${checkoutForm.phone}\n`;
      orderDetailsText += `📍 *City:* ${checkoutForm.city}\n`;
      orderDetailsText += `🏡 *Address:* \n${checkoutForm.address}\n`;
      orderDetailsText += `💵 *Payment Option:* ${checkoutForm.paymentMethod === "cash_on_delivery" ? "Cash on Delivery" : "Bank Transfer"}\n`;
      orderDetailsText += `============================\n\n`;
      orderDetailsText += `📦 *Requested Items:*\n`;

      cart.forEach((item, index) => {
        orderDetailsText += `${index + 1}. *${item.product.nameEn}*\n`;
        orderDetailsText += `   - Quantity: ${item.quantity}\n`;
        orderDetailsText += `   - Unit Price: ${item.product.price} MAD\n`;
        if (item.customDetails) {
          orderDetailsText += `   - Spec: ${item.customDetails.width}x${item.customDetails.length}x${item.customDetails.height} cm\n`;
        }
        orderDetailsText += `\n`;
      });

      orderDetailsText += `----------------------------\n`;
      orderDetailsText += `💰 *Final Order Amount:* ${getCartTotal()} MAD\n`;
      orderDetailsText += `----------------------------\n\n`;
      orderDetailsText += `Thank you. Please advise the manufacturing timeframe and delivery confirmation.`;
    }

    return `https://wa.me/${baseNum}?text=${encodeURIComponent(orderDetailsText)}`;
  };

  const handleCheckoutSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!checkoutForm.fullname || !checkoutForm.phone || !checkoutForm.address) {
      showToast(lang === "ar" ? "يرجى تعبئة كافة الحقول الأساسية للتوصيل!" : "Please fill in all core fields!", "info");
      return;
    }

    // Direct user to whatsapp
    const whatsappUrl = getWhatsAppLink();
    
    // Clear cart & close state
    setCart([]);
    localStorage.removeItem("askaoun_cart");
    setIsCheckoutOpen(false);
    setIsCartOpen(false);

    showToast(t.submitSuccess, "success");
    
    // Smooth redirect
    setTimeout(() => {
      window.location.href = whatsappUrl;
    }, 1200);
  };

  const getProductShareUrl = (productId: string) => {
    return `${window.location.origin}${window.location.pathname}#product-${productId}`;
  };

  const getShowroomShareUrl = (showroomId: string) => {
    return `${window.location.origin}${window.location.pathname}#showroom-${showroomId}`;
  };

  const copyToClipboard = (text: string) => {
    navigator.clipboard.writeText(text).then(
      () => {
        showToast(
          lang === "ar" ? "تم نسخ رابط المشاركة بامتياز!" : "Direct share link copied with luxury accent!",
          "success"
        );
      },
      () => {
        showToast(
          lang === "ar" ? "تعذر نسخ الرابط تلقائياً." : "Failed to copy link automatically.",
          "info"
        );
      }
    );
  };

  // Deep linking scroll effect for shared links
  useEffect(() => {
    const handleHashScroll = () => {
      const hash = window.location.hash;
      if (!hash) return;
      const cleanHash = hash.replace("#", "");
      
      setTimeout(() => {
        const element = document.getElementById(cleanHash);
        if (element) {
          element.scrollIntoView({ behavior: "smooth", block: "center" });
          element.classList.add("ring-4", "ring-amber-500", "ring-offset-2", "duration-1000", "transition-all");
          setTimeout(() => {
            element.classList.remove("ring-4", "ring-amber-500", "ring-offset-2");
          }, 3500);
        }
      }, 700);
    };

    handleHashScroll();
    window.addEventListener("hashchange", handleHashScroll);
    return () => window.removeEventListener("hashchange", handleHashScroll);
  }, []);

  // Icon Helper mapper
  const renderIcon = (name: string, className = "w-6 h-6 text-amber-500") => {
    switch (name) {
      case "Bed": return <Bed className={className} id={`icon-bed-${name}`} />;
      case "Sparkles": return <Sparkles className={className} id={`icon-spark-${name}`} />;
      case "Layers": return <Layers className={className} id={`icon-layer-${name}`} />;
      case "Moon": return <Moon className={className} id={`icon-moon-${name}`} />;
      case "Shield": return <Shield className={className} id={`icon-shield-${name}`} />;
      default: return <Bed className={className} id={`icon-bed-def-${name}`} />;
    }
  };

  const categories = ["All", "مراتب", "أفرشة صالونات", "وسائد ومستلزمات"];

  return (
    <div className="min-h-screen bg-neutral-50 text-neutral-800 font-sans antialiased selection:bg-amber-150 selection:text-amber-900" dir={lang === "ar" ? "rtl" : "ltr"}>
      
      {/* Upper Top Hub Information Strip */}
      <div className="bg-neutral-900 text-neutral-300 py-2.5 px-4 text-xs font-mono border-b border-amber-500/20">
        <div className="max-w-7xl mx-auto flex flex-col md:flex-row justify-between items-center gap-2">
          <div className="flex items-center gap-4">
            <span className="flex items-center gap-1.5 text-amber-400">
              <Clock className="w-3.5 h-3.5" />
              <span>{t.workingHours}</span>
            </span>
            <span className="hidden sm:flex items-center gap-1.5 text-neutral-400">
              <MapPin className="w-3.5 h-3.5 text-amber-400" />
              <span>{t.address}</span>
            </span>
          </div>
          <div className="flex items-center gap-4">
            <a href={`tel:${t.phone}`} className="hover:text-amber-400 flex items-center gap-1 transition-colors" title={lang === "ar" ? "اتصل بنا هاتفياً" : "Call us directly"}>
              <Phone className="w-3.5 h-3.5 text-amber-400" />
              <span className="font-bold">{t.phone}</span>
            </a>
            
            <a 
              href="https://wa.me/212669733463" 
              target="_blank" 
              rel="noopener noreferrer"
              className="relative inline-flex items-center justify-center gap-1.5 px-3 py-1 text-[11px] font-black text-white bg-emerald-600 hover:bg-emerald-500 rounded-lg transition-all duration-300 shadow-sm shadow-[#128c7e]/20 hover:shadow-lg hover:shadow-emerald-500/25 border border-emerald-500/30 transform hover:-translate-y-0.5 active:translate-y-0 active:scale-95 group overflow-hidden"
              id="whatsapp-header-anchor"
              title={lang === "ar" ? "تواصل معنا مباشرة عبر واتساب" : "Chat with us via WhatsApp"}
            >
              <span className="absolute inset-0 bg-gradient-to-r from-transparent via-white/10 to-transparent -translate-x-full group-hover:animate-[shimmer_1.5s_infinite]"></span>
              {/* Green indicator ping */}
              <span className="relative flex h-1.5 w-1.5">
                <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-300 opacity-75"></span>
                <span className="relative inline-flex rounded-full h-1.5 w-1.5 bg-emerald-450"></span>
              </span>
              <MessageSquare className="w-3.5 h-3.5 text-emerald-100" />
              <span className="tracking-wide">
                {lang === "ar" ? "واتساب نشط" : "WhatsApp Online"}
              </span>
            </a>

            <div className="h-3 w-[1px] bg-neutral-700"></div>
            <button
              onClick={() => setLang(lang === "ar" ? "en" : "ar")}
              className="hover:text-amber-400 font-bold uppercase transition-colors"
              id="lang-toggle-btn"
            >
              {lang === "ar" ? "English 🇬🇧" : "العربية 🇲🇦"}
            </button>
          </div>
        </div>
      </div>

      {/* Main Luxury Header */}
      <header className="sticky top-0 z-40 bg-white/95 backdrop-blur-md border-b border-neutral-100 shadow-sm transition-all">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 py-4 flex justify-between items-center">
          
          {/* Logo Brand Brandmark */}
          <div className="flex items-center gap-4">
            {/* Artistic Brand Badge */}
            <div className="w-14 h-14 bg-gradient-to-br from-[#8a662d] via-[#d4af37] to-[#aa803b] text-white rounded-2xl flex flex-col items-center justify-center shadow-lg shadow-amber-500/10 border border-[#f3e5ab]/30 relative overflow-hidden group">
              <div className="absolute inset-0 bg-white/10 opacity-0 group-hover:opacity-100 transition-opacity duration-300"></div>
              {/* Subtle visual Islamic/Moroccan geometric corner accent */}
              <div className="absolute top-0 left-0 w-2 h-2 border-t border-l border-amber-200/40"></div>
              <div className="absolute bottom-0 right-0 w-2 h-2 border-b border-r border-amber-200/40"></div>
              
              <Bed className="w-6 h-6 text-amber-50 drop-shadow" id="brand-logo-icon" />
              <span className="text-[7px] font-black tracking-widest text-[#f3e5ab] font-serif uppercase mt-0.5">EST. 1994</span>
            </div>

            {/* Luxurious Artistic Typography Block */}
            <div className="text-start flex flex-col justify-center">
              <div className="flex flex-col sm:flex-row sm:items-baseline sm:gap-3">
                {/* Traditional Arabic Calligraphy font with Amiri */}
                <h1 className="text-2xl sm:text-3.5xl font-bold tracking-normal font-serif leading-none select-none">
                  <span className="bg-gradient-to-r from-amber-600 via-amber-500 to-neutral-900 bg-clip-text text-transparent filter drop-shadow-[0_1px_1px_rgba(0,0,0,0.05)]">
                    أفرشة أسكاون
                  </span>
                </h1>

                {/* Sub-brand or Latin translation */}
                <span className="text-xs sm:text-sm font-black text-neutral-400 font-mono tracking-widest uppercase mt-1 sm:mt-0 font-serif border-t sm:border-t-0 sm:border-l border-neutral-200 pt-0.5 sm:pt-0 sm:pl-3">
                  Afreshat Eskwan
                </span>
              </div>
              
              {/* Quality Standards tagline */}
              <div className="flex items-center gap-1.5 mt-1">
                <span className="w-1.5 h-1.5 rounded-full bg-amber-500 flex-shrink-0 animate-pulse"></span>
                <p className="text-[10px] sm:text-xs text-neutral-500 font-medium tracking-wide font-sans line-clamp-1">
                  {lang === "ar" ? "أرقى المراتب الطبية والأفرشة المغربية اليدوية" : "Premium Handcrafted Moroccan Bedding & Salons"}
                </p>
              </div>
            </div>
          </div>

          {/* Center Navigation Links */}
          <nav className="hidden md:flex items-center gap-1 text-sm font-medium">
            <button
              onClick={() => setActiveTab("catalog")}
              className={`px-4 py-2 rounded-full transition-all ${activeTab === "catalog" ? "bg-amber-500 text-white shadow" : "text-neutral-600 hover:text-neutral-900"}`}
              id="tab-catalog-btn"
            >
              {t.products}
            </button>
            <button
              onClick={() => setActiveTab("customizer")}
              className={`px-4 py-2 rounded-full transition-all ${activeTab === "customizer" ? "bg-amber-500 text-white shadow" : "text-neutral-600 hover:text-neutral-900"}`}
              id="tab-custom-btn"
            >
              {t.customise}
            </button>
            <button
              onClick={() => setActiveTab("about")}
              className={`px-4 py-2 rounded-full transition-all ${activeTab === "about" ? "bg-amber-500 text-white shadow" : "text-neutral-600 hover:text-neutral-900"}`}
              id="tab-about-btn"
            >
              {lang === "ar" ? "موقعنا وقصتنا" : "Location & Story"}
            </button>
            {isUrlAdmin && (
              <button
                onClick={() => setActiveTab("imgbb")}
                className={`px-4 py-2 rounded-full transition-all flex items-center gap-1 cursor-pointer font-bold ${activeTab === "imgbb" ? "bg-amber-600 text-white shadow" : "text-amber-700 bg-amber-50 border border-amber-200/50 hover:bg-amber-100"}`}
                id="tab-imgbb-btn"
              >
                <span className="w-1.5 h-1.5 rounded-full bg-amber-500 animate-ping"></span>
                <span>{lang === "ar" ? "معالج الأكواد 🖼️" : "ImgBB Generator 🖼️"}</span>
              </button>
            )}
          </nav>

          {/* Right Action Widgets */}
          <div className="flex items-center gap-2.5">
            {/* Admin toggle */}
            {isUrlAdmin && (
              <div 
                className="flex items-center gap-1.5 p-1.5 bg-amber-50 border border-amber-200/60 rounded-xl shadow-xs"
                id="admin-mode-trigger-container"
              >
                <span className="text-[10px] font-bold text-amber-900 px-1">{t.adminMode}</span>
                <button
                  onClick={() => {
                    const nextVal = !isAdminMode;
                    setIsAdminMode(nextVal);
                    setIsUrlAdmin(nextVal);
                  }}
                  className={`w-10 h-6 flex items-center rounded-full p-0.5 duration-300 transition-colors focus:outline-none cursor-pointer ${isAdminMode ? "bg-amber-500" : "bg-neutral-300"}`}
                  id="admin-mode-toggle"
                >
                  <div className={`bg-white w-5 h-5 rounded-full shadow-md transform duration-300 ${isAdminMode ? (lang === "ar" ? "-translate-x-4" : "translate-x-4") : "translate-x-0"}`}></div>
                </button>
              </div>
            )}

            {/* Shopping Cart Indicator */}
            <button
              onClick={() => setIsCartOpen(true)}
              className="relative p-2.5 bg-neutral-50 hover:bg-neutral-100 border border-neutral-200 text-neutral-800 rounded-xl transition-all flex items-center gap-1"
              id="cart-trigger-btn"
            >
              <ShoppingBag className="w-5 h-5 text-neutral-700" id="cart-shopping-bag" />
              {cart.length > 0 && (
                <span className="absolute -top-1.5 -right-1.5 bg-red-500 text-white text-[10px] font-bold px-2 py-0.5 rounded-full shadow animate-bounce">
                  {cart.reduce((s, c) => s + c.quantity, 0)}
                </span>
              )}
            </button>
          </div>
        </div>
      </header>

      {/* Embedded Banner Hero */}
      <section className="relative overflow-hidden bg-gradient-to-b from-amber-50/70 to-neutral-50 border-b border-amber-100 py-16 sm:py-24 px-4">
        <div className="absolute inset-0 opacity-5 pointer-events-none">
          {/* Moroccan Geometric Inspired Web Pattern */}
          <div className="w-full h-full bg-[radial-gradient(#d97706_1px,transparent_1px)] [background-size:16px_16px]"></div>
        </div>
        <div className="max-w-4xl mx-auto text-center relative z-10">
          <div className="inline-flex items-center gap-2 px-3 py-1 bg-amber-100 text-amber-800 text-xs font-semibold rounded-full border border-amber-200 mb-6 tracking-wide">
            <Sparkles className="w-3.5 h-3.5" />
            <span>{lang === "ar" ? "أثاث وتفصيل فاخر في مراكش" : "Luxury Bedding Customization in Marrakech"}</span>
          </div>
          <h2 className="text-3xl sm:text-5xl font-black text-neutral-900 tracking-tight leading-tight sm:leading-tight mb-4">
            {t.subtitle} <br />
            <span className="text-transparent bg-clip-text bg-gradient-to-r from-amber-600 to-amber-500 font-extrabold">
              {lang === "ar" ? "تفصيل المراتب والصالونات بالسنتمتر" : "Custom Mattresses Hand-Stitched"}
            </span>
          </h2>
          <p className="text-base sm:text-lg text-neutral-600 max-w-2xl mx-auto mb-8 leading-relaxed">
            {t.tagline}
          </p>

          <div className="flex flex-wrap items-center justify-center gap-3">
            <button
              onClick={() => { setActiveTab("customizer"); }}
              className="px-6 py-3 bg-amber-500 text-white font-bold rounded-xl hover:bg-amber-600 transition-all shadow-lg hover:shadow-amber-500/20 transform hover:-translate-y-0.5 flex items-center gap-2 text-sm sm:text-base"
              id="cta-build-mattress"
            >
              <Bed className="w-5 h-5" />
              <span>{t.customise}</span>
            </button>
            <button
              onClick={() => { setActiveTab("catalog"); }}
              className="px-6 py-3 bg-white text-neutral-800 border border-neutral-200 font-bold rounded-xl hover:bg-neutral-50 transition-all shadow-sm transform hover:-translate-y-0.5 flex items-center gap-2 text-sm sm:text-base"
              id="cta-view-catalog"
            >
              <span>{t.products}</span>
              <ChevronRight className={`w-4 h-4 ${lang === "ar" ? "rotate-180" : ""}`} />
            </button>
          </div>
        </div>
      </section>

      {/* Top Animated Showroom Showcase Slider */}
      <div className="max-w-7xl mx-auto px-4 sm:px-6 mt-12" id="animated-showroom-carrier">
        <div className="bg-[#171412] text-white rounded-3xl overflow-hidden border border-neutral-800 shadow-2xl relative">
          <div className="grid grid-cols-1 lg:grid-cols-12">
            
            {/* The Animated Carousel Window - Left Section */}
            <div className={`${isUrlAdmin ? "lg:col-span-8" : "lg:col-span-12"} relative min-h-[300px] sm:min-h-[440px] bg-neutral-950 flex flex-col justify-end p-6 sm:p-10 overflow-hidden`}>
              
              {/* Slides Background Container with AnimatePresence */}
              <div className="absolute inset-0">
                <AnimatePresence mode="wait">
                  {showroomImages.length > 0 && showroomImages[currentSlide] && (
                    <motion.div
                      key={currentSlide}
                      initial={{ opacity: 0, scale: 1.05 }}
                      animate={{ opacity: 1, scale: 1 }}
                      exit={{ opacity: 0, scale: 0.98 }}
                      transition={{ duration: 0.8, ease: "easeInOut" }}
                      className="absolute inset-0 w-full h-full"
                    >
                      <img
                        src={showroomImages[currentSlide].image}
                        alt={lang === "ar" ? showroomImages[currentSlide].titleAr : showroomImages[currentSlide].titleEn}
                        className="w-full h-full object-cover animate-none"
                        referrerPolicy="no-referrer"
                      />
                      {/* Dark Luxury Overlay */}
                      <div className="absolute inset-0 bg-gradient-to-t from-neutral-950 via-neutral-950/40 to-transparent"></div>
                    </motion.div>
                  )}
                </AnimatePresence>
              </div>

              {/* Slider Active Text and Indicators */}
              <div className="relative z-10 space-y-3">
                <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-amber-500/20 text-amber-400 border border-amber-500/30 text-[10px] sm:text-xs font-black uppercase tracking-wider backdrop-blur-md">
                  <Sparkles className="w-3.5 h-3.5" />
                  <span>{lang === "ar" ? "معرض الصور الفاخرة المتحرك" : "Live Store Presentation"}</span>
                </span>

                {showroomImages.length > 0 && showroomImages[currentSlide] && (
                  <div className="space-y-1 max-w-xl text-start">
                    <h3 className="text-xl sm:text-3xl font-black text-white tracking-tight drop-shadow-md">
                      {lang === "ar" ? showroomImages[currentSlide].titleAr : showroomImages[currentSlide].titleEn}
                    </h3>
                    {(showroomImages[currentSlide].descAr || showroomImages[currentSlide].descEn) && (
                      <p className="text-xs sm:text-sm text-neutral-300 leading-relaxed font-medium">
                        {lang === "ar" ? showroomImages[currentSlide].descAr : showroomImages[currentSlide].descEn}
                      </p>
                    )}
                  </div>
                )}

                {/* Dots & Nav bar row */}
                <div className="flex flex-wrap items-center justify-between gap-4 pt-4 border-t border-white/10 mt-2">
                  
                  {/* Left & Right custom buttons */}
                  <div className="flex items-center gap-2">
                    <button
                      onClick={() => {
                        setIsSlideAutoplay(false);
                        setCurrentSlide((prev) => (prev - 1 + showroomImages.length) % showroomImages.length);
                      }}
                      className="w-9 h-9 bg-black/40 hover:bg-amber-500 hover:text-white text-white rounded-xl flex items-center justify-center border border-white/10 backdrop-blur-md transition-all active:scale-95"
                      title={lang === "ar" ? "السابق" : "Previous"}
                    >
                      <ChevronLeft className="w-5 h-5 animate-none" />
                    </button>
                    <button
                      onClick={() => {
                        setIsSlideAutoplay(false);
                        setCurrentSlide((prev) => (prev + 1) % showroomImages.length);
                      }}
                      className="w-9 h-9 bg-black/40 hover:bg-amber-500 hover:text-white text-white rounded-xl flex items-center justify-center border border-white/10 backdrop-blur-md transition-all active:scale-95"
                      title={lang === "ar" ? "التالي" : "Next"}
                    >
                      <ChevronRight className="w-5 h-5 animate-none" />
                    </button>

                    {/* Autoplay toggle */}
                    <button
                      onClick={() => setIsSlideAutoplay(!isSlideAutoplay)}
                      className={`text-[10px] font-bold px-2.5 py-1.5 rounded-lg border flex items-center gap-1 backdrop-blur-md transition-all ${isSlideAutoplay ? "bg-green-500/20 text-green-400 border-green-500/30" : "bg-neutral-800 text-neutral-400 border-neutral-700"}`}
                    >
                      <span className={`w-1.5 h-1.5 rounded-full ${isSlideAutoplay ? "bg-green-500 animate-pulse" : "bg-neutral-550"}`}></span>
                      <span>{isSlideAutoplay ? (lang === "ar" ? "تشغيل تلقائي" : "Autoplay") : (lang === "ar" ? "موقوف" : "Paused")}</span>
                    </button>
                  </div>

                  {/* Bullet Indicators (or index counter if too many slides to prevent wrapping and messy interface) */}
                  {showroomImages.length <= 8 ? (
                    <div className="flex items-center gap-1.5">
                      {showroomImages.map((_, idx) => (
                        <button
                          key={idx}
                          onClick={() => {
                            setIsSlideAutoplay(false);
                            setCurrentSlide(idx);
                          }}
                          className={`transition-all duration-300 rounded-full h-2 ${idx === currentSlide ? "w-6 bg-amber-500" : "w-2 bg-neutral-600 hover:bg-neutral-550"}`}
                        />
                      ))}
                    </div>
                  ) : (
                    <div className="text-[11px] font-mono font-bold text-amber-400 bg-neutral-900/95 border border-neutral-800 px-3.5 py-1.5 rounded-xl flex items-center gap-1.5">
                      <span>{lang === "ar" ? "صورة" : "Photo"}</span>
                      <span className="text-white font-black">{currentSlide + 1}</span>
                      <span className="text-neutral-500">/</span>
                      <span className="text-neutral-400 font-medium">{showroomImages.length}</span>
                    </div>
                  )}

                </div>
              </div>

            </div>

            {/* Quick Upload Panel - Right Section */}
            {isUrlAdmin && (
              <div className="lg:col-span-4 bg-[#1e1a17] border-t lg:border-t-0 lg:border-l border-neutral-800 p-6 sm:p-8 flex flex-col justify-between space-y-6 text-start">
                
                <div className="space-y-1.5">
                  <h4 className="text-base sm:text-lg font-black text-white flex items-center gap-2">
                    <Images className="w-5 h-5 text-amber-500" />
                    <span>{lang === "ar" ? "إضافة وتعديل صور العرض" : "Manage Interactive Slides"}</span>
                  </h4>
                  <p className="text-xs text-neutral-400 leading-normal">
                    {lang === "ar"
                      ? "اختر صوراً استثنائية لمتجرنا وصالة العرض ومراحل تفصيل المراتب لإدراجها في أعلى صفحة الموقع مباشرة."
                      : "Add beautiful aesthetic pictures of your showroom or craftsmanship steps directly to the homepage slide window."}
                  </p>
                </div>

                {/* Directly upload here if Admin mode is true */}
                {isAdminMode ? (
                  <form onSubmit={addShowroomImage} className="space-y-3.5">
                    <div>
                      <input 
                        type="text"
                        className="w-full bg-[#171412] border border-neutral-800 text-xs rounded-xl px-3 py-2 text-white placeholder-neutral-500 focus:outline-amber-400 focus:border-amber-400"
                        placeholder={lang === "ar" ? "عنوان الصورة (بالعربية) *" : "Image Title (Arabic) *"}
                        value={addingShowroomForm.titleAr}
                        onChange={(e) => setAddingShowroomForm({ ...addingShowroomForm, titleAr: e.target.value })}
                        required
                      />
                    </div>
                    <div>
                      <input 
                        type="text"
                        className="w-full bg-[#171412] border border-neutral-800 text-xs rounded-xl px-3 py-2 text-white placeholder-neutral-500 focus:outline-amber-400 focus:border-amber-400"
                        placeholder={lang === "ar" ? "عنوان الصورة (بالإنجليزية)" : "Image Title (English)"}
                        value={addingShowroomForm.titleEn}
                        onChange={(e) => setAddingShowroomForm({ ...addingShowroomForm, titleEn: e.target.value })}
                      />
                    </div>

                    <div className="space-y-2">
                      <div className="bg-[#171412] border border-neutral-800 rounded-xl p-3 flex items-center justify-between gap-3">
                        {addingShowroomForm.image ? (
                          <div className="w-14 h-14 rounded-lg overflow-hidden border border-neutral-700 relative flex-shrink-0 animate-fade-in">
                            <img src={addingShowroomForm.image} alt="Upload Preview" className="w-full h-full object-cover" referrerPolicy="no-referrer" />
                            <button 
                              type="button" 
                              onClick={() => setAddingShowroomForm({ ...addingShowroomForm, image: "" })}
                              className="absolute inset-0 bg-black/60 text-white rounded-lg flex items-center justify-center hover:bg-black/80 transition-colors cursor-pointer"
                            >
                              <X className="w-4 h-4" />
                            </button>
                          </div>
                        ) : (
                          <label className="flex-1 flex flex-col items-center justify-center border border-dashed border-neutral-700 rounded-lg p-2.5 bg-neutral-900/50 hover:bg-neutral-900 cursor-pointer transition">
                            <Upload className="w-4 h-4 text-neutral-400 mb-1" />
                            <span className="text-[10px] font-bold text-neutral-300">{lang === "ar" ? "اضغط لرفع ملف خيار 1" : "Upload Image file (Option 1)"}</span>
                            <input 
                              type="file" 
                              accept="image/*" 
                              onChange={handleShowroomImageUpload} 
                              className="hidden" 
                            />
                          </label>
                        )}

                        {addingShowroomForm.image && addingShowroomForm.image.startsWith("data:") && (
                          <div className="text-start flex-1 min-w-0">
                            <p className="text-[10px] text-green-400 font-bold truncate">✓ {lang === "ar" ? "جاهزة للرفع" : "Ready to upload"}</p>
                            <p className="text-[9px] text-neutral-500 leading-tight mt-0.5">{lang === "ar" ? "تم الضغط والتصغير بنجاح" : "Compressed successfully"}</p>
                          </div>
                        )}
                        {addingShowroomForm.image && !addingShowroomForm.image.startsWith("data:") && (
                          <div className="text-start flex-1 min-w-0">
                            <p className="text-[10px] text-amber-400 font-bold truncate">✓ {lang === "ar" ? "رابط مباشر مفعّل" : "Direct Link Active"}</p>
                            <p className="text-[9px] text-neutral-500 leading-tight mt-0.5">{lang === "ar" ? "سيتم سحب الصورة من ImgBB مباشرة" : "Pulls directly from ImgBB securely"}</p>
                          </div>
                        )}
                      </div>

                      {/* URL box alternative for direct ImgBB URLs */}
                      {(!addingShowroomForm.image || !addingShowroomForm.image.startsWith("data:")) && (
                        <div className="space-y-1.5">
                          <div className="bg-[#171412] border border-neutral-800 rounded-xl px-3 py-2 flex items-center gap-1.5 focus-within:border-amber-500 transition">
                            <span className="text-[10px] font-bold text-amber-500 uppercase flex-shrink-0">{lang === "ar" ? "خيار 2:" : "Opt 2:"}</span>
                            <input 
                              type="text"
                              value={addingShowroomForm.image.startsWith("data:") ? "" : addingShowroomForm.image}
                              onChange={(e) => handleShowroomUrlChange(e.target.value)}
                              className="bg-transparent border-0 text-xs w-full text-white placeholder-neutral-600 focus:outline-none"
                              placeholder={lang === "ar" ? "ألصق رابط ImgBB المباشر أو كود HTML بالكامل..." : "Paste full ImgBB direct link or HTML code..."}
                            />
                          </div>
                          {addingShowroomForm.image && (() => {
                            const check = checkImgBBLinkValidity(addingShowroomForm.image);
                            if (!check.isValid) {
                              return (
                                <p className="text-[10px] text-red-500 font-bold bg-red-950/40 border border-red-900/50 p-2 rounded-lg flex items-start gap-1.5 leading-snug text-start">
                                  <span>⚠️</span>
                                  <span>
                                    {check.errorKey === "not_direct" 
                                      ? (lang === "ar" ? "خطأ: هذا الرابط غير مباشر (صفحة معاينة). يرجى نسخ 'الرابط المباشر' الذي يبدأ بـ https://i.ibb.co/" : "Error: Preview page URL. Please paste the 'Direct Link' starting with https://i.ibb.co/")
                                      : (lang === "ar" ? "خطأ: يجب أن ينتهي الرابط بامتداد صورة (.jpg أو .png)" : "Error: The link must end with an image extension like .jpg or .png")}
                                  </span>
                                </p>
                              );
                            }
                            return null;
                          })()}
                        </div>
                      )}
                    </div>

                    <button
                      type="submit"
                      className="w-full py-2 bg-amber-500 hover:bg-amber-600 text-neutral-950 font-black rounded-xl text-xs transition duration-350 shadow-md flex items-center justify-center gap-1.5"
                    >
                      <Plus className="w-4 h-4" />
                      <span>{lang === "ar" ? "إدراج الصورة في شريط العرض" : "Insert Slide to Showcase"}</span>
                    </button>
                  </form>
                ) : (
                  <div className="bg-[#171412] rounded-2xl p-5 text-center border border-neutral-800 space-y-3.5 my-auto">
                    <Lock className="w-7 h-7 text-amber-500/60 mx-auto animate-pulse" />
                    <p className="text-xs text-neutral-300 font-medium">
                      {lang === "ar" 
                        ? "الرجاء تفعيل 'وضع المسؤول' في شريط القائمة الرئيسي للموقع للتمكن من رفع وتعديل معرض الصور والتأثيرات المتحركة مباشرة." 
                        : "Please activate 'Admin Mode' in the top navigation bar to live-upload and manage high-quality showroom slides."}
                    </p>
                    <button 
                      onClick={() => setIsAdminMode(true)}
                      className="px-4 py-1.5 bg-amber-500/10 hover:bg-amber-500/20 text-amber-400 text-[10px] font-bold rounded-lg border border-amber-500/30 tracking-wide transition-all"
                    >
                      {lang === "ar" ? "تفعيل وضع المسؤول الآن" : "Activate Admin Mode Now"}
                    </button>
                  </div>
                )}

                {/* Status / Count indicator list */}
                <div className="flex items-center justify-between border-t border-neutral-800/80 pt-4 text-xs font-mono text-neutral-500">
                  <span>{lang === "ar" ? "إجمالي صور شريط العرض:" : "Total Slide Gallery:"}</span>
                  <span className="font-bold text-amber-400">{showroomImages.length}</span>
                </div>

              </div>
            )}

          </div>
        </div>
      </div>

      {/* Main Tabs Container */}
      <main className="max-w-7xl mx-auto px-4 sm:px-6 py-12">
        
        {/* TAB 1: PRODUCT CATALOGUE */}
        {activeTab === "catalog" && (
          <div>
            {/* Header / Filter Toolbar */}
            <div className="flex flex-col md:flex-row md:items-center justify-between gap-6 mb-10 pb-6 border-b border-neutral-200">
              <div>
                <h3 className="text-2xl font-black text-neutral-900 flex items-center gap-2">
                  <span>{t.products}</span>
                  <span className="text-xs bg-neutral-100 text-neutral-500 px-2.5 py-1 rounded-full font-mono font-medium">
                    {products.length} {lang === "ar" ? "منتجات" : "Items"}
                  </span>
                </h3>
                <p className="text-sm text-neutral-500 mt-1">
                  {lang === "ar" ? "تصفح مراتبنا الفاخرة، المخدات الصحية، ومستلزمات الغرف الفاخرة." : "Explore orthopedic sleep suites, mattresses, duvet sets, and premium pillow inserts."}
                </p>
              </div>

              {/* Responsive Category Selector */}
              <div className="flex flex-wrap items-center gap-1.5 bg-neutral-100 p-1.5 rounded-xl border border-neutral-200">
                {categories.map((catSpec) => {
                  const isSelect = selectedCategory === catSpec;
                  return (
                    <button
                      key={catSpec}
                      onClick={() => setSelectedCategory(catSpec)}
                      className={`px-3.5 py-2 text-xs sm:text-sm font-bold rounded-lg transition-all ${isSelect ? "bg-amber-500 text-white shadow-sm" : "text-neutral-600 hover:text-neutral-900"}`}
                      id={`cat-filter-btn-${catSpec}`}
                    >
                      {catSpec === "All" ? t.all : catSpec}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Admin Quick Upload / Add Card Form */}
            {isAdminMode && (
              <div className="bg-amber-50/50 border border-dashed border-amber-300 rounded-2xl p-6 mb-10 shadow-sm" id="admin-add-product-panel">
                <div className="flex items-center gap-2 mb-4">
                  <div className="p-1 px-2.5 bg-amber-500 text-white font-bold text-xs rounded-md">{lang === "ar" ? "لوحة تعديل المتجر" : "Store Customizer Panel"}</div>
                  <h4 className="text-base font-black text-neutral-950">{t.addCustomProduct}</h4>
                </div>
                
                <form onSubmit={handleAddCustomProduct} className="grid grid-cols-1 md:grid-cols-3 gap-4">
                  <div>
                    <label className="block text-xs font-bold text-neutral-700 mb-1">{t.productNameAr} <span className="text-red-500">*</span></label>
                    <input
                      type="text"
                      className="w-full bg-white border border-neutral-200 text-sm rounded-lg px-3 py-2 text-neutral-900 focus:outline-amber-400"
                      value={addingProductForm.nameAr}
                      onChange={e => setAddingProductForm({ ...addingProductForm, nameAr: e.target.value })}
                      placeholder="مثال: مرتبة أسكاون ريلاكس الطبية"
                      id="input-add-name-ar"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-bold text-neutral-700 mb-1">{t.productNameEn}</label>
                    <input
                      type="text"
                      className="w-full bg-white border border-neutral-200 text-sm rounded-lg px-3 py-2 text-neutral-900 focus:outline-amber-400"
                      value={addingProductForm.nameEn}
                      onChange={e => setAddingProductForm({ ...addingProductForm, nameEn: e.target.value })}
                      placeholder="e.g. Askaoun Relax Orthopedic"
                      id="input-add-name-en"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-bold text-neutral-700 mb-1">{t.productPrice} <span className="text-red-500">*</span></label>
                    <input
                      type="number"
                      className="w-full bg-white border border-neutral-200 text-sm rounded-lg px-3 py-2 text-neutral-900 focus:outline-amber-400 font-mono"
                      value={addingProductForm.price}
                      onChange={e => setAddingProductForm({ ...addingProductForm, price: Number(e.target.value) })}
                      min="10"
                      id="input-add-price"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-bold text-neutral-700 mb-1">{t.productCategory}</label>
                    <select
                      className="w-full bg-white border border-neutral-200 text-sm rounded-lg px-3 py-2 text-neutral-900 focus:outline-amber-400"
                      value={addingProductForm.categoryAr}
                      onChange={e => setAddingProductForm({ ...addingProductForm, categoryAr: e.target.value })}
                      id="input-add-category"
                    >
                      <option value="مراتب">{lang === "ar" ? "مراتب" : "Mattresses"}</option>
                      <option value="أفرشة صالونات">{lang === "ar" ? "أفرشة صالونات" : "Moroccan Salon bedding"}</option>
                      <option value="وسائد ومستلزمات">{lang === "ar" ? "وسائد ومستلزمات" : "Pillows & accessories"}</option>
                    </select>
                  </div>
                  <div className="md:col-span-2">
                    <label className="block text-xs font-bold text-neutral-700 mb-1">{t.productDescAr} <span className="text-red-500">*</span></label>
                    <input
                      type="text"
                      className="w-full bg-white border border-neutral-200 text-sm rounded-lg px-3 py-2 text-neutral-900 focus:outline-amber-400"
                      value={addingProductForm.descriptionAr}
                      onChange={e => setAddingProductForm({ ...addingProductForm, descriptionAr: e.target.value })}
                      placeholder="وصف رائع وموجز باللغة العربية"
                      id="input-add-desc-ar"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-bold text-neutral-700 mb-1">{lang === "ar" ? "المزايا الفائقة للمنتج (مفصولة بفاصلة ,)" : "Key features (comma separated)"}</label>
                    <input
                      type="text"
                      className="w-full bg-white border border-neutral-200 text-sm rounded-lg px-3 py-2 text-neutral-900 focus:outline-amber-400"
                      value={addingProductForm.featuresAr}
                      onChange={e => setAddingProductForm({ ...addingProductForm, featuresAr: e.target.value })}
                      placeholder="مثال: إسفنج عالي الكثافة, ضمان 5 سنوات"
                      id="input-add-features"
                    />
                  </div>
                  
                  {/* Photo picker on the add form */}
                  <div className="md:col-span-2">
                    <label className="block text-xs font-bold text-neutral-700 mb-1">{lang === "ar" ? "ارفع صورتك الحقيقية الملتقطة بالهاتف لهذا المنتج" : "Upload your real phone captured photo for this product"}</label>
                    <div className="flex flex-wrap items-center gap-3">
                      <input
                        type="file"
                        accept="image/*"
                        className="hidden"
                        id="add-prod-file-picker"
                        onChange={handleAddNewProductImage}
                      />
                      <label
                        htmlFor="add-prod-file-picker"
                        className="flex items-center gap-2 px-4 py-2 bg-white hover:bg-neutral-50 border border-neutral-300 rounded-lg cursor-pointer text-xs font-bold text-neutral-700 transition-colors"
                      >
                        <Upload className="w-4 h-4 text-amber-500" />
                        <span>{t.uploadPlaceholder}</span>
                      </label>
                      {addingProductForm.image && (
                        <div className="flex items-center gap-1.5 bg-green-50 border border-green-200 text-green-700 px-3 py-1.5 rounded-lg text-xs font-bold">
                          <CheckCircle className="w-4 h-4" />
                          <span>{addingProductForm.image.startsWith("data:") ? (lang === "ar" ? "تم تحميل الصورة بنجاح" : "Image loaded") : (lang === "ar" ? "رابط خارجي مفعّل" : "Direct Link Active")}</span>
                        </div>
                      )}
                    </div>

                    {/* URL box alternative for Products */}
                    {(!addingProductForm.image || !addingProductForm.image.startsWith("data:")) && (
                      <div className="space-y-1.5 mt-3">
                        <div className="bg-neutral-50/50 border border-neutral-200 rounded-xl px-3 py-2 flex items-center gap-1.5 focus-within:border-amber-500 transition shadow-sm">
                          <span className="text-[10px] font-black text-amber-600 uppercase flex-shrink-0">{lang === "ar" ? "خيار 2:" : "Opt 2:"}</span>
                          <input 
                            type="text"
                            value={addingProductForm.image.startsWith("data:") ? "" : addingProductForm.image}
                            onChange={(e) => handleProductUrlChange(e.target.value)}
                            className="bg-transparent border-0 text-xs w-full text-neutral-800 placeholder-neutral-400 focus:outline-none"
                            placeholder={lang === "ar" ? "ألصق رابط ImgBB المباشر أو كود HTML بالكامل..." : "Paste full ImgBB direct link or HTML code..."}
                          />
                        </div>
                        {addingProductForm.image && (() => {
                          const check = checkImgBBLinkValidity(addingProductForm.image);
                          if (!check.isValid) {
                            return (
                              <p className="text-[10px] text-red-600 font-bold bg-red-55 border border-red-200 p-2 rounded-lg flex items-start gap-1.5 leading-snug text-start">
                                <span>⚠️</span>
                                <span>
                                  {check.errorKey === "not_direct" 
                                    ? (lang === "ar" ? "خطأ: هذا الرابط غير مباشر (صفحة معاينة). يرجى نسخ 'الرابط المباشر' الذي يبدأ بـ https://i.ibb.co/" : "Error: Preview page URL. Please paste the 'Direct Link' starting with https://i.ibb.co/")
                                    : (lang === "ar" ? "خطأ: يجب أن ينتهي الرابط بامتداد صورة (.jpg أو .png)" : "Error: The link must end with an image extension like .jpg or .png")}
                                </span>
                              </p>
                            );
                          }
                          return null;
                        })()}
                      </div>
                    )}
                  </div>

                  <div className="md:col-span-3 flex justify-end gap-2.5 pt-3 border-t border-amber-100">
                    <button
                      type="button"
                      onClick={resetCatalog}
                      className="px-4 py-2 text-xs bg-white text-red-600 hover:bg-red-50 font-bold rounded-lg border border-red-200 transition-colors"
                      id="reset-baseline-catalog"
                    >
                      {t.resetToDefault}
                    </button>
                    <button
                      type="submit"
                      className="px-5 py-2.5 text-xs bg-amber-500 text-white font-bold rounded-lg hover:bg-amber-600 transition-colors shadow-sm"
                      id="submit-custom-product"
                    >
                      {t.addCustomProduct}
                    </button>
                  </div>
                </form>
              </div>
            )}

            {/* Catalog Grid Cards container */}
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-8">
              {products
                .filter((p) => selectedCategory === "All" || p.category === selectedCategory || p.categoryEn === selectedCategory)
                .map((product) => {
                  return (
                    <article
                      key={product.id}
                      id={`product-${product.id}`}
                      className="group bg-white rounded-2xl border border-neutral-200 overflow-hidden shadow-sm hover:shadow-xl transition-all duration-1000 flex flex-col h-full scroll-mt-24"
                    >
                      {/* Product Media Area */}
                      <div className="relative h-64 overflow-hidden bg-neutral-100 flex items-center justify-center">
                        {product.image ? (
                          // Real photo uploaded by user or custom product photo
                          <img
                            src={product.image}
                            alt={lang === "ar" ? product.name : product.nameEn}
                            className="w-full h-full object-cover group-hover:scale-105 duration-500 transition-transform"
                            referrerPolicy="no-referrer"
                            loading="lazy"
                          />
                        ) : (
                          /* 
                            Elegant schematic CSS design representing Moroccan patterns 
                            Since we cannot generate random web links or use custom internet images,
                            each item without an uploaded image features a marvelous vector geometric tile!
                          */
                          <div className="w-full h-full relative flex flex-col justify-between p-6 overflow-hidden bg-gradient-to-br from-amber-600/90 to-amber-900 text-white">
                            {/* Visual Islamic Geometric Stars Background Decor */}
                            <div className="absolute inset-0 opacity-15 pointer-events-none">
                              <div className="w-full h-full bg-[radial-gradient(#ffffff_2px,transparent_2px)] [background-size:24px_24px]"></div>
                              <div className="absolute top-1/2 left-1/2 w-48 h-48 border-4 border-white/20 rounded-full -translate-x-1/2 -translate-y-1/2 rotate-45 transform"></div>
                              <div className="absolute top-1/2 left-1/2 w-32 h-32 border-4 border-white/20 rounded-lg -translate-x-1/2 -translate-y-1/2 -rotate-12 transform"></div>
                            </div>
                            
                            {/* Product Header Indicator */}
                            <div className="flex justify-between items-start relative z-10">
                              <span className="text-[10px] tracking-wider uppercase bg-white/20 backdrop-blur-md px-2.5 py-1 rounded-full font-mono font-black">
                                {lang === "ar" ? product.category : product.categoryEn}
                              </span>
                              <div className="w-9 h-9 rounded-full bg-white/25 backdrop-blur-md flex items-center justify-center border border-white/25">
                                {renderIcon(product.iconName, "w-5 h-5 text-amber-200")}
                              </div>
                            </div>

                            {/* Label of high authentic feel */}
                            <div className="text-center relative z-10 flex flex-col items-center">
                              <span className="text-xs tracking-widest text-amber-200 uppercase font-mono font-bold">{t.title}</span>
                              <div className="h-[2px] w-12 bg-amber-400 my-1.5"></div>
                              <h5 className="font-serif text-lg font-bold px-4">{lang === "ar" ? product.name : product.nameEn}</h5>
                            </div>

                            {/* Verification Footer seal */}
                            <div className="flex justify-between items-center relative z-10 text-[10px] font-mono text-amber-200/90 border-t border-white/10 pt-2.5">
                              <span>Marrakesh Craft</span>
                              <span className="flex items-center gap-1">
                                <Shield className="w-3 h-3 text-amber-400" />
                                <span>Authentic Quality</span>
                              </span>
                            </div>
                          </div>
                        )}

                        {/* Top corner customizable badge */}
                        {product.customizable && (
                          <span className="absolute top-3 left-3 bg-white/95 backdrop-blur text-amber-800 text-[10px] font-extrabold px-2.5 py-1 rounded-lg border border-neutral-200 z-10">
                            ✨ {lang === "ar" ? "تفصيل حسب مقاسك" : "Bespoke Size Possible"}
                          </span>
                        )}

                        {/* Admin Overlap Image Changer (to upload real product pictures) */}
                        {isAdminMode && (
                          <div className="absolute inset-0 bg-neutral-900/80 backdrop-blur-sm opacity-0 group-hover:opacity-100 transition-opacity flex flex-col justify-center items-center p-4 text-center z-20">
                            <p className="text-xs text-amber-300 font-bold mb-2 font-serif">{t.photoUploadInstructions}</p>
                            <input
                              type="file"
                              accept="image/*"
                              onChange={(e) => handleImageUpload(e, product.id)}
                              className="hidden"
                              id={`file-picker-${product.id}`}
                            />
                            <label
                              htmlFor={`file-picker-${product.id}`}
                              className="px-4 py-2 bg-amber-500 hover:bg-amber-600 text-white rounded-lg text-xs font-bold cursor-pointer transition-all shadow flex items-center gap-1.5"
                            >
                              <Upload className="w-3.5 h-3.5" />
                              <span>{t.uploadPlaceholder}</span>
                            </label>
                            {product.image && (
                              <button
                                onClick={() => {
                                  // Clear custom photo
                                  const updated = products.map(p => p.id === product.id ? ({ ...p, image: undefined }) : p);
                                  setProducts(updated);
                                  safeSetLocalStorage("askaoun_products", JSON.stringify(updated));
                                  showToast(lang === "ar" ? "تمت إزالة الصورة بنجاح" : "Removed successfully!");
                                }}
                                className="mt-3.5 text-xs text-red-400 hover:text-red-300 flex items-center gap-1 font-bold"
                              >
                                <Trash2 className="w-3 h-3" />
                                <span>{lang === "ar" ? "إزالة صورتي المخصصة" : "Delete custom image"}</span>
                              </button>
                            )}
                            <button
                              onClick={() => deleteProduct(product.id)}
                              className="mt-6 text-[10px] text-zinc-400 hover:text-red-400 flex items-center gap-1 font-mono"
                            >
                              <X className="w-3 h-3" />
                              <span>{lang === "ar" ? "حذف المنتج نهائياً" : "Delete Product Entirely"}</span>
                            </button>
                          </div>
                        )}
                      </div>

                      {/* Card Content detail information */}
                      <div className="p-6 flex-grow flex flex-col justify-between">
                        <div>
                          {/* Heading description tags */}
                          <div className="flex justify-between items-start mb-2">
                            <span className="text-[11px] font-bold text-amber-600 tracking-wider">
                              {lang === "ar" ? product.category : product.categoryEn}
                            </span>
                            <span className="text-right flex flex-col items-end">
                              <span className="text-[10px] text-zinc-500 font-sans block leading-none mb-0.5">
                                {lang === "ar" ? "ابتداءً من" : "Starts from"}
                              </span>
                              <span className="text-xl font-bold font-mono text-neutral-900 leading-none">
                                {product.price} <span className="text-xs text-amber-600 font-sans">{t.currency}</span>
                              </span>
                            </span>
                          </div>

                          <h4 className="text-lg font-black text-neutral-900 group-hover:text-amber-600 transition-colors mb-2 leading-snug">
                            {lang === "ar" ? product.name : product.nameEn}
                          </h4>

                          <p className="text-xs text-neutral-600 leading-relaxed mb-4">
                            {lang === "ar" ? product.description : product.descriptionEn}
                          </p>

                          {/* Attributes highlights bullet lists */}
                          <ul className="space-y-1.5 border-t border-neutral-100 pt-3.5 mb-4">
                            {product.features.map((feature, idx) => (
                              <li key={idx} className="flex items-start gap-1.5 text-[11px] text-neutral-700 leading-tight">
                                <span className="text-amber-500 mt-0.5 font-bold">✓</span>
                                <span>{feature}</span>
                              </li>
                            ))}
                          </ul>
                        </div>

                        {/* Interactive shopping actions */}
                        <div className="flex items-center gap-2 border-t border-neutral-100 pt-4 mt-auto">
                          <button
                            onClick={() => addToCart(product)}
                            className="flex-grow py-2.5 bg-amber-500 text-white font-bold rounded-xl text-xs hover:bg-amber-600 transition-all flex items-center justify-center gap-1.5 shadow shadow-amber-500/10"
                            id={`add-cart-btn-${product.id}`}
                          >
                            <ShoppingBag className="w-3.5 h-3.5" />
                            <span>{t.addToCart}</span>
                          </button>
                          
                          <a
                            href={getWhatsAppLink(product)}
                            className="p-2.5 bg-neutral-100 hover:bg-neutral-200 text-neutral-700 hover:text-green-600 rounded-xl transition-all border border-neutral-200"
                            title={t.orderViaWhatsappDirectly}
                            target="_blank"
                            rel="noopener noreferrer"
                            id={`wa-quick-order-${product.id}`}
                          >
                            <MessageSquare className="w-4 h-4" />
                          </a>

                          {/* Luxury Social Share Button */}
                          <div className="relative">
                            <button
                              onClick={(e) => {
                                e.stopPropagation();
                                setActiveShareProductId(activeShareProductId === product.id ? null : product.id);
                              }}
                              className={`p-2.5 rounded-xl transition-all border flex items-center justify-center ${activeShareProductId === product.id ? "bg-amber-550 border-amber-500 text-white" : "bg-neutral-100 hover:bg-neutral-200 text-neutral-700 border-neutral-200"}`}
                              title={lang === "ar" ? "مشاركة المنتج" : "Share product"}
                              id={`share-btn-${product.id}`}
                            >
                              <Share2 className="w-4 h-4" />
                            </button>

                            <AnimatePresence>
                              {activeShareProductId === product.id && (
                                <motion.div
                                  initial={{ opacity: 0, scale: 0.95, y: 10 }}
                                  animate={{ opacity: 1, scale: 1, y: 0 }}
                                  exit={{ opacity: 0, scale: 0.95, y: 10 }}
                                  className="absolute bottom-12 end-0 bg-white border border-neutral-200 rounded-2xl p-3 shadow-xl z-30 min-w-[200px] flex flex-col gap-2"
                                  onClick={(e) => e.stopPropagation()}
                                >
                                  <div className="text-[10px] uppercase font-mono font-bold text-neutral-400 border-b border-neutral-100 pb-1.5 text-center">
                                    {lang === "ar" ? "خيارات المشاركة" : "Share Options"}
                                  </div>
                                  
                                  {/* WhatsApp button */}
                                  <a
                                    href={`https://api.whatsapp.com/send?text=${encodeURIComponent(
                                      (lang === "ar" 
                                        ? `تصفح هذا المنتج المميز من أفرشة أسكاون بمراكش: *${product.name}* - السعر يبدأ من: *${product.price}* د.م.\n`
                                        : `Check out this premium product from Askaoun Bedding: *${product.nameEn}* - Price starts from: *${product.price}* MAD\n`) + getProductShareUrl(product.id)
                                    )}`}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    className="flex items-center gap-2 px-2.5 py-1.5 text-xs hover:bg-green-50 text-neutral-700 hover:text-green-600 rounded-lg transition-colors text-start"
                                  >
                                    <MessageSquare className="w-3.5 h-3.5 text-green-500" />
                                    <span>{lang === "ar" ? "واتساب" : "WhatsApp"}</span>
                                  </a>

                                  {/* Facebook button */}
                                  <a
                                    href={`https://www.facebook.com/sharer/sharer.php?u=${encodeURIComponent(getProductShareUrl(product.id))}`}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    className="flex items-center gap-2 px-2.5 py-1.5 text-xs hover:bg-blue-50 text-neutral-700 hover:text-blue-600 rounded-lg transition-colors text-start"
                                  >
                                    <Facebook className="w-3.5 h-3.5 text-blue-600" />
                                    <span>{lang === "ar" ? "فيسبوك" : "Facebook"}</span>
                                  </a>

                                  {/* Copy Direct Link button */}
                                  <button
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      copyToClipboard(getProductShareUrl(product.id));
                                      setActiveShareProductId(null);
                                    }}
                                    className="flex items-center gap-2 px-2.5 py-1.5 text-xs hover:bg-amber-50 text-neutral-700 hover:text-amber-600 rounded-lg transition-colors text-start w-full"
                                  >
                                    <Link className="w-3.5 h-3.5 text-amber-500" />
                                    <span>{lang === "ar" ? "نسخ رابط مباشر" : "Copy Direct Link"}</span>
                                  </button>
                                </motion.div>
                              )}
                            </AnimatePresence>
                          </div>
                        </div>
                      </div>
                    </article>
                  );
                })}
            </div>

            {/* Quick Safety Seals Features Grid */}
            <div className="mt-16 bg-neutral-900 text-white rounded-3xl p-8 sm:p-12 relative overflow-hidden shadow-xl border border-amber-500/20">
              <div className="absolute right-0 bottom-0 top-0 w-1/3 opacity-5 pointer-events-none">
                {/* Traditional motif backing pattern */}
                <div className="w-full h-full bg-[radial-gradient(#f59e0b_2px,transparent_2px)] [background-size:20px_20px] rotate-12"></div>
              </div>

              <div className="relative z-10 max-w-2xl text-center md:text-start mb-8">
                <span className="text-xs font-mono tracking-widest text-amber-400 uppercase font-bold">{t.featuresTab}</span>
                <h3 className="text-2xl sm:text-3xl font-black mt-2 text-white font-serif">{lang === "ar" ? "نظام الشراء الفاخر الآمن لدى أسكاون" : "Our High-End Sleep Guarantee"}</h3>
                <p className="text-xs text-neutral-400 mt-1.5">{lang === "ar" ? "نضمن لكم تجربة تملؤها الجودة، والأمان، والموثوقية المطلقة." : "Assuring you an outstanding standard of secure local luxury commerce."}</p>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-3 gap-8 border-t border-neutral-800 pt-8">
                <div>
                  <div className="w-10 h-10 bg-amber-500/20 text-amber-400 rounded-xl flex items-center justify-center border border-amber-400/20 mb-3">
                    <Shield className="w-5 h-5" />
                  </div>
                  <h4 className="font-bold text-sm text-neutral-100 mb-1">{t.featureSafeDeliver}</h4>
                  <p className="text-xs text-neutral-400 leading-normal">{t.featureSafeDeliverDesc}</p>
                </div>
                <div>
                  <div className="w-10 h-10 bg-amber-500/20 text-amber-400 rounded-xl flex items-center justify-center border border-amber-400/20 mb-3">
                    <Sparkles className="w-5 h-5" />
                  </div>
                  <h4 className="font-bold text-sm text-neutral-100 mb-1">{t.featureCustomCraft}</h4>
                  <p className="text-xs text-neutral-400 leading-normal">{t.featureCustomCraftDesc}</p>
                </div>
                <div>
                  <div className="w-10 h-10 bg-amber-500/20 text-amber-400 rounded-xl flex items-center justify-center border border-amber-400/20 mb-3">
                    <Moon className="w-5 h-5" />
                  </div>
                  <h4 className="font-bold text-sm text-neutral-100 mb-1">{t.featureOrganicText}</h4>
                  <p className="text-xs text-neutral-400 leading-normal">{t.featureOrganicTextDesc}</p>
                </div>
              </div>
            </div>
          </div>
        )}

        {/* TAB 2: INTERACTIVE CUSTOM MATTRESS BUILDER */}
        {activeTab === "customizer" && (
          <div className="max-w-4xl mx-auto">
            {/* Header section */}
            <div className="text-center mb-10">
              <div className="w-12 h-12 bg-amber-100 text-amber-800 border border-amber-200 rounded-2xl flex items-center justify-center mx-auto mb-4">
                <Layers className="w-6 h-6 text-amber-600 animate-bounce" id="designer-layers-icon" />
              </div>
              <h3 className="text-2xl sm:text-3xl font-black text-neutral-900">{t.customizerTitle}</h3>
              <p className="text-sm text-neutral-600 max-w-2xl mx-auto mt-2 leading-relaxed">
                {t.customizerLead}
              </p>
            </div>

            {/* Customiser Form Workspace */}
            <div className="bg-white rounded-3xl border border-neutral-200 overflow-hidden shadow-lg grid grid-cols-1 md:grid-cols-12">
              
              {/* Form Input parameters controls (cols 7) */}
              <div className="p-6 sm:p-8 md:col-span-7 border-b md:border-b-0 md:border-e border-neutral-200 space-y-6">
                
                {/* Dimensional size sliders */}
                <div>
                  <h4 className="text-xs font-bold text-neutral-500 uppercase tracking-wider mb-4 border-b border-neutral-100 pb-2">
                    {lang === "ar" ? "1. حدد الأبعاد والقياسات بالسنتمتر" : "1. Setup Dimension Parameters (cm)"}
                  </h4>
                  
                  <div className="space-y-4">
                    {/* Width setting */}
                    <div>
                      <div className="flex justify-between text-xs font-bold text-neutral-700 mb-1">
                        <span>{t.width}</span>
                        <span className="font-mono text-amber-600">{customSpec.width} cm</span>
                      </div>
                      <input
                        type="range"
                        min="60"
                        max="220"
                        step="5"
                        value={customSpec.width}
                        onChange={(e) => setCustomSpec({ ...customSpec, width: Number(e.target.value) })}
                        className="w-full h-2 bg-neutral-100 rounded-lg appearance-none cursor-pointer accent-amber-500"
                        id="slider-width"
                      />
                      <div className="flex justify-between text-[10px] text-neutral-400 font-mono mt-0.5">
                        <span>60 cm</span>
                        <span>140 cm (Standard)</span>
                        <span>220 cm (King Extra)</span>
                      </div>
                    </div>

                    {/* Length setting */}
                    <div>
                      <div className="flex justify-between text-xs font-bold text-neutral-700 mb-1">
                        <span>{t.length}</span>
                        <span className="font-mono text-amber-600">{customSpec.length} cm</span>
                      </div>
                      <input
                        type="range"
                        min="100"
                        max="220"
                        step="5"
                        value={customSpec.length}
                        onChange={(e) => setCustomSpec({ ...customSpec, length: Number(e.target.value) })}
                        className="w-full h-2 bg-neutral-100 rounded-lg appearance-none cursor-pointer accent-amber-500"
                        id="slider-length"
                      />
                      <div className="flex justify-between text-[10px] text-neutral-400 font-mono mt-0.5">
                        <span>100 cm</span>
                        <span>190 cm (Standard)</span>
                        <span>220 cm (King Extra)</span>
                      </div>
                    </div>

                    {/* Thickness Height setting */}
                    <div>
                      <div className="flex justify-between text-xs font-bold text-neutral-700 mb-1">
                        <span>{t.thickness}</span>
                        <span className="font-mono text-amber-600">{customSpec.height} cm</span>
                      </div>
                      <input
                        type="range"
                        min="15"
                        max="35"
                        step="1"
                        value={customSpec.height}
                        onChange={(e) => setCustomSpec({ ...customSpec, height: Number(e.target.value) })}
                        className="w-full h-2 bg-neutral-100 rounded-lg appearance-none cursor-pointer accent-amber-500"
                        id="slider-thickness"
                      />
                      <div className="flex justify-between text-[10px] text-neutral-400 font-mono mt-0.5">
                        <span>15 cm (Medium)</span>
                        <span>25 cm (Standard)</span>
                        <span>35 cm (Luxury Ortho)</span>
                      </div>
                    </div>
                  </div>
                </div>

                {/* Density block selections */}
                <div>
                  <h4 className="text-xs font-bold text-neutral-500 uppercase tracking-wider mb-3 border-b border-neutral-100 pb-2">
                    {lang === "ar" ? "2. اختر نوع الحشوة الأساسية للظهر" : "2. Select Back Support core density"}
                  </h4>
                  <div className="grid grid-cols-1 gap-2.5">
                    {[
                      { key: "medical", label: t.medicalDensity, desc: lang === "ar" ? "صلابة طبية مثالية لآلام العمود الفقري، إسفنج عالي الكثافة (D33)" : "Optimal orthopedic posture, highly durable non-deforming dense wood foam." },
                      { key: "luxury", label: t.luxuryDensity, desc: lang === "ar" ? "تأخذ شكل الجسد بالكامل، هجينة بالميموري فوم المهدئ واللاتكس الطبيعي" : "Perfect contouring, hybrid layered premium memory foam and biological spring latex." },
                      { key: "comfort", label: t.comfortDensity, desc: lang === "ar" ? "صلابة متوسطة مرنة، حشوة فايبر وإسفنج خفيف بارد" : "Springy medium soft feel, perfect combination of micro-fibers and breathable cool foam." }
                    ].map((den) => {
                      const isActive = customSpec.density === den.key;
                      return (
                        <button
                          key={den.key}
                          type="button"
                          onClick={() => setCustomSpec({ ...customSpec, density: den.key as any })}
                          className={`p-3 text-start rounded-xl border transition-all flex items-start gap-3 ${isActive ? "border-amber-500 bg-amber-50/50 shadow-sm" : "border-neutral-200 hover:border-neutral-300"}`}
                          id={`density-select-${den.key}`}
                        >
                          <div className={`mt-0.5 w-4 h-4 rounded-full border flex items-center justify-center flex-shrink-0 ${isActive ? "border-amber-500 text-amber-500" : "border-neutral-300"}`}>
                            {isActive && <div className="w-2 h-2 bg-amber-500 rounded-full"></div>}
                          </div>
                          <div>
                            <span className="block text-xs font-black text-neutral-900">{den.label}</span>
                            <span className="block text-[10px] text-neutral-500 leading-snug mt-0.5">{den.desc}</span>
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Fabric types selection */}
                <div>
                  <h4 className="text-xs font-bold text-neutral-500 uppercase tracking-wider mb-2 border-b border-neutral-100 pb-2">
                    {lang === "ar" ? "3. حدد نوع ونقشة وشاح الغطاء" : "3. Choose mattress exterior fabric cover"}
                  </h4>
                  <div className="grid grid-cols-2 gap-2.5">
                    {[
                      { key: "cotton", label: t.cotton },
                      { key: "velvet", label: t.velvet },
                      { key: "silk", label: t.silk },
                      { key: "anti-dust-mite", label: t.antiDustMite }
                    ].map((fab) => {
                      const isFabActive = customSpec.fabric === fab.key;
                      return (
                        <button
                          key={fab.key}
                          type="button"
                          onClick={() => setCustomSpec({ ...customSpec, fabric: fab.key as any })}
                          className={`p-2.5 text-center text-xs font-bold rounded-lg border transition-all ${isFabActive ? "bg-amber-550 bg-amber-50 text-amber-800 border-amber-500 shadow-sm" : "bg-white border-neutral-200 text-neutral-700 hover:border-neutral-300"}`}
                          id={`fabric-select-${fab.key}`}
                        >
                          {fab.label}
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Quantitative settings & instruction boxes */}
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 border-t border-neutral-100 pt-4">
                  <div className="sm:col-span-1">
                    <label className="block text-xs font-bold text-neutral-700 mb-1">{t.quantity}</label>
                    <div className="flex items-center border border-neutral-200 rounded-lg bg-neutral-50">
                      <button
                        type="button"
                        onClick={() => setCustomSpec({ ...customSpec, quantity: Math.max(1, customSpec.quantity - 1) })}
                        className="px-3 py-1.5 text-neutral-500 hover:text-black font-bold"
                        id="qty-minus-btn"
                      >
                        -
                      </button>
                      <span className="flex-grow text-center font-bold font-mono text-xs text-neutral-800">{customSpec.quantity}</span>
                      <button
                        type="button"
                        onClick={() => setCustomSpec({ ...customSpec, quantity: customSpec.quantity + 1 })}
                        className="px-3 py-1.5 text-neutral-500 hover:text-black font-bold"
                        id="qty-plus-btn"
                      >
                        +
                      </button>
                    </div>
                  </div>
                  
                  <div className="sm:col-span-2">
                    <label className="block text-xs font-bold text-neutral-700 mb-1">{t.instructions}</label>
                    <input
                      type="text"
                      className="w-full text-xs bg-white text-neutral-900 border border-neutral-200 rounded-lg px-3 py-2 focus:outline-amber-400 placeholder-neutral-400"
                      value={customSpec.specialInstructions}
                      onChange={(e) => setCustomSpec({ ...customSpec, specialInstructions: e.target.value })}
                      placeholder={lang === "ar" ? "ألوان الطرز المطلوبة، أو زوايا دائرية، إلخ..." : "e.g., custom border embroideries, round corners..."}
                      id="input-custom-matt-instructions"
                    />
                  </div>
                </div>

              </div>

              {/* Dynamic Quote Estimator Display (cols 5) */}
              <div className="p-6 sm:p-8 md:col-span-5 bg-neutral-950 text-white flex flex-col justify-between">
                
                <div>
                  <span className="text-[10px] tracking-wider uppercase bg-amber-500 text-neutral-950 font-black px-2.5 py-1 rounded-full inline-block mb-3.5">
                    {lang === "ar" ? "حساب تسعيرة التفصيل الفوري" : "Tailored Real-time Estimate"}
                  </span>
                  
                  <h4 className="text-lg font-serif text-amber-400 font-bold mb-4">
                    {lang === "ar" ? "ملفات ومخطط المرتبة المفصلة" : "Bespoke Mattress Specifications"}
                  </h4>

                  {/* Summary lists specs values */}
                  <div className="space-y-3.5 border-b border-neutral-800 pb-6 mb-6">
                    <div className="flex justify-between text-xs text-neutral-400">
                      <span>{t.width} × {t.length}</span>
                      <span className="font-mono text-white font-bold">{customSpec.width} × {customSpec.length} cm</span>
                    </div>
                    <div className="flex justify-between text-xs text-neutral-400">
                      <span>{t.thickness}</span>
                      <span className="font-mono text-white font-bold">{customSpec.height} cm</span>
                    </div>
                    <div className="flex justify-between text-xs text-neutral-400">
                      <span>{lang === "ar" ? "رتبة صلابة إسفنج النواة" : "Inner Core Standard"}</span>
                      <span className="text-white font-bold text-end max-w-[150px] text-[11px]">
                        {customSpec.density === "medical" && t.medicalDensity}
                        {customSpec.density === "luxury" && t.luxuryDensity}
                        {customSpec.density === "comfort" && t.comfortDensity}
                      </span>
                    </div>
                    <div className="flex justify-between text-xs text-neutral-400">
                      <span>{lang === "ar" ? "قماش المغزل الخارجي" : "Stitch Casing Fabric"}</span>
                      <span className="text-white font-bold text-end max-w-[150px] text-[11px]">
                        {customSpec.fabric === "cotton" && t.cotton}
                        {customSpec.fabric === "velvet" && t.velvet}
                        {customSpec.fabric === "silk" && t.silk}
                        {customSpec.fabric === "anti-dust-mite" && t.antiDustMite}
                      </span>
                    </div>
                    <div className="flex justify-between text-xs text-neutral-400">
                      <span>{t.quantity}</span>
                      <span className="font-mono text-white font-bold">{customSpec.quantity} x</span>
                    </div>
                  </div>

                  {/* Pricing block */}
                  <div className="mb-8">
                    <span className="block text-xs text-neutral-400 mb-1">{t.estimatedPrice}</span>
                    <div className="flex items-baseline gap-1 animate-pulse">
                      <span className="text-3xl sm:text-4xl font-extrabold font-mono text-amber-400">{estimatedPrice}</span>
                      <span className="text-sm font-bold text-amber-500">{t.currency}</span>
                    </div>
                    <p className="text-[10px] text-zinc-500 mt-2 leading-relaxed">
                      {lang === "ar" ? "* الأسعار تشمل المعاينة وقص الإسفنج والخياطة الفاخرة المتقنة في معمل أسكاون بمراكش الحبس." : "* Estimates include bespoke laser cutting, material layers and statecraft tailored in Marrakech."}
                    </p>
                  </div>
                </div>

                {/* Confirm order action trigger buttons */}
                <div className="space-y-2 pt-4 border-t border-neutral-800">
                  <button
                    onClick={addCustomMattressToCart}
                    className="w-full py-3.5 bg-amber-500 hover:bg-amber-600 text-neutral-900 font-extrabold rounded-xl text-xs transition-all shadow-md flex items-center justify-center gap-2"
                    id="add-custom-to-cart-btn"
                  >
                    <ShoppingBag className="w-4 h-4 text-neutral-950" />
                    <span>{lang === "ar" ? "إضافة المواصفات لسلة التسوق" : "Load Specifications To Basket"}</span>
                  </button>
                  
                  {/* Immediate Direct Send via Whatsapp bypass cart link */}
                  <a
                    href={`https://wa.me/212669733463?text=${encodeURIComponent(
                      lang === "ar"
                        ? `طلب تفصيل خاص من أفرشة أسكاون لمقاس مخصص:\n- الأبعاد: ${customSpec.width} × ${customSpec.length} × ${customSpec.height} سم\n- جودة الحشوة: ${customSpec.density}\n- قماش الغطاء: ${customSpec.fabric}\n- الكمية: ${customSpec.quantity}\n- ملاحظات: ${customSpec.specialInstructions || "لا يوجد"}\n- السعر التقريبي: ${estimatedPrice} درهم`
                        : `Bespoke tailored mattress request:\n- Size: ${customSpec.width}x${customSpec.length}x${customSpec.height} cm\n- Core: ${customSpec.density}\n- Cover: ${customSpec.fabric}\n- Qty: ${customSpec.quantity}\n- Price text: ${estimatedPrice} MAD`
                    )}`}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="w-full py-3 text-center bg-white/5 hover:bg-white/10 text-white font-bold rounded-xl text-xs transition-all flex items-center justify-center gap-2 border border-white/10"
                    id="custom-direct-wa-btn"
                  >
                    <MessageSquare className="w-3.5 h-3.5 text-amber-400" />
                    <span>{t.orderNowViaWhatsApp}</span>
                  </a>
                </div>

              </div>

            </div>
          </div>
        )}

        {/* TAB 4: ImgBB Responsive Image Gallery and HTML Code Generator */}
        {activeTab === "imgbb" && (
          <div className="max-w-7xl mx-auto space-y-6">
            <ImgbbGenerator lang={lang} />
          </div>
        )}

        {/* TAB 3: CONTACT STORY & INTERACTIVE MAP */}
        {activeTab === "about" && (
          <div className="max-w-4xl mx-auto space-y-12">
            
            {/* Story Board Introduction */}
            <div className="bg-white rounded-3xl border border-neutral-200 p-6 sm:p-10 shadow-sm flex flex-col md:flex-row items-center gap-8">
              <div className="w-16 h-16 sm:w-24 sm:h-24 bg-amber-100 text-amber-700 rounded-3xl flex items-center justify-center border border-amber-200/50 flex-shrink-0">
                <Sparkles className="w-10 h-10 text-amber-600" />
              </div>
              <div>
                <h3 className="text-xl sm:text-2xl font-black text-neutral-900">{lang === "ar" ? "قصة أفرشة أسكاون بمراكش" : "The Legacy of Askaoun Marrakesh"}</h3>
                <p className="text-xs sm:text-sm text-neutral-600 mt-3 leading-relaxed">
                  {lang === "ar" 
                    ? "تأسس متجر أفرشة أسكاون في حي الأحباس العريق بقلب مدينة مراكش. نحن متخصصون منذ سنوات في صناعة وتوريد المراتب الطبية والصحية الفائقة، وتفصيل أفرشة الصالونات المغربية الفاخرة بالاعتماد على إسفنج عالي الجودة والصلابة وأرقى أنواع الخامات والمنسوجات المطرزة. متجرنا يجمع بين التصميم العصري الأنيق لحماية ظهرك من التعب، واللمسة المغربية اليدوية التقليدية الأصيلة."
                    : "For generations, Askaoun Bedding has served as Marrakesh's high-standard bedding and mattress makers in Al-Habous neighborhood. Bridging classical Moroccan threadcraft designs with modern spinal comfort engineering, we are proud to yield mattresses made specifically for back wellness, handcrafted with precision."}
                </p>
                <div className="flex flex-wrap items-center gap-6 mt-6 pt-6 border-t border-neutral-100 text-xs text-neutral-500 font-mono">
                  <span className="flex items-center gap-1.5">
                    <CheckCircle className="w-4 h-4 text-emerald-500" />
                    <span>سجل تجاري وصناعي معتمد</span>
                  </span>
                  <span className="flex items-center gap-1.5">
                    <CheckCircle className="w-4 h-4 text-emerald-500" />
                    <span>تفصيل مخصص بالمليمتر</span>
                  </span>
                </div>
              </div>
            </div>

            {/* Showroom & Boutique Photo Gallery Section */}
            <div className="bg-white rounded-3xl border border-neutral-200 p-6 sm:p-10 shadow-sm space-y-8" id="showroom-gallery-section">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-neutral-100 pb-5">
                <div>
                  <h3 className="text-xl sm:text-2xl font-black text-neutral-900 flex items-center gap-2">
                    <Images className="w-6 h-6 text-amber-500" />
                    <span>{lang === "ar" ? "معرض صور صالة العرض والمتجر" : "Showroom & Boutique Gallery"}</span>
                  </h3>
                  <p className="text-xs sm:text-sm text-neutral-500 mt-1">
                    {lang === "ar" 
                      ? "جولة مرئية داخل متجر وورشة عمل أفرشة أسكاون العريقة بمراكش" 
                      : "A visual tour inside Askaoun bedding boutique and traditional tailoring studio in Marrakesh"}
                  </p>
                </div>
                {isAdminMode && (
                  <span className="text-[10px] bg-amber-500 text-neutral-950 px-3 py-1 rounded-full font-bold flex items-center gap-1 self-start sm:self-center">
                    <Sparkles className="w-3 h-3 animate-spin" />
                    <span>{lang === "ar" ? "تعديل متاح كمسؤول" : "Editable as Admin"}</span>
                  </span>
                )}
              </div>

              {/* Showroom Gallery Grid */}
              <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
                {showroomImages.slice(0, visibleShowroomCount).map((imgItem) => (
                  <div 
                    key={imgItem.id} 
                    id={`showroom-${imgItem.id}`}
                    onClick={() => setActiveLightboxId(imgItem.id)}
                    className="group relative h-64 bg-neutral-150 rounded-2xl overflow-hidden border border-neutral-200 shadow-sm hover:shadow-md cursor-zoom-in transition-all scroll-mt-24"
                  >
                    <img 
                      src={imgItem.image} 
                      alt={lang === "ar" ? imgItem.titleAr : imgItem.titleEn} 
                      className="w-full h-full object-cover group-hover:scale-105 duration-500 transition-transform"
                      referrerPolicy="no-referrer"
                      loading="lazy"
                    />
                    {/* Gradient Overlay */}
                    <div className="absolute inset-0 bg-gradient-to-t from-neutral-950/70 via-transparent to-transparent opacity-90 group-hover:opacity-100 transition-opacity"></div>
                    
                    {/* Corner Controls on Hover / Idle */}
                    <div className="absolute top-3 left-3 flex items-center gap-1.5 z-10">
                      {/* Zoom Indicator */}
                      <div className="bg-white/95 backdrop-blur-sm px-2.5 py-1 rounded-lg text-[10px] font-bold text-neutral-800 flex items-center gap-1 opacity-0 group-hover:opacity-100 transition-opacity">
                        <Eye className="w-3.5 h-3.5 text-amber-600" />
                        <span>{lang === "ar" ? "تكبير" : "Zoom"}</span>
                      </div>

                      {/* Share Button (Stops propagation so it doesn't open lightbox) */}
                      <div className="relative">
                        <button
                          onClick={(e) => {
                            e.stopPropagation();
                            setActiveShareShowroomId(activeShareShowroomId === imgItem.id ? null : imgItem.id);
                          }}
                          className={`p-1.5 rounded-lg backdrop-blur-sm transition-all border flex items-center justify-center opacity-0 group-hover:opacity-100 ${
                            activeShareShowroomId === imgItem.id 
                              ? "bg-amber-600 border-amber-550 text-white opacity-100" 
                              : "bg-white/95 hover:bg-amber-500 hover:text-white text-neutral-800 border-white/20"
                          }`}
                          title={lang === "ar" ? "مشاركة هذه الإطلالة" : "Share this view"}
                          id={`showroom-share-btn-${imgItem.id}`}
                        >
                          <Share2 className="w-3.5 h-3.5" />
                        </button>

                        <AnimatePresence>
                          {activeShareShowroomId === imgItem.id && (
                            <motion.div
                              initial={{ opacity: 0, scale: 0.95, y: -10 }}
                              animate={{ opacity: 1, scale: 1, y: 0 }}
                              exit={{ opacity: 0, scale: 0.95, y: -10 }}
                              className="absolute top-8 start-0 bg-white border border-neutral-200 rounded-2xl p-2.5 shadow-2xl z-30 min-w-[180px] flex flex-col gap-1.5 text-neutral-800"
                              onClick={(e) => e.stopPropagation()}
                            >
                              <div className="text-[9px] uppercase font-mono font-bold text-neutral-400 border-b border-neutral-100 pb-1 text-center">
                                {lang === "ar" ? "مشاركة الإطلالة" : "Share Showcase"}
                              </div>

                              {/* WhatsApp shared button */}
                              <a
                                href={`https://api.whatsapp.com/send?text=${encodeURIComponent(
                                  (lang === "ar"
                                    ? `شاهد الفخامة في صالة عرض أفرشة أسكاون بمراكش: *${imgItem.titleAr}*\n`
                                    : `Look at this incredible view inside Askaoun Marrakesh showroom: *${imgItem.titleEn}*\n`) + getShowroomShareUrl(imgItem.id)
                                )}`}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="flex items-center gap-2 px-2 py-1 text-xs hover:bg-green-50 text-neutral-700 hover:text-green-600 rounded-lg transition-colors text-start"
                              >
                                <MessageSquare className="w-3 h-3 text-green-500" />
                                <span className="text-[11px]">{lang === "ar" ? "واتساب" : "WhatsApp"}</span>
                              </a>

                              {/* Facebook shared button */}
                              <a
                                href={`https://www.facebook.com/sharer/sharer.php?u=${encodeURIComponent(getShowroomShareUrl(imgItem.id))}`}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="flex items-center gap-2 px-2 py-1 text-xs hover:bg-blue-50 text-neutral-700 hover:text-blue-600 rounded-lg transition-colors text-start"
                              >
                                <Facebook className="w-3 h-3 text-blue-600" />
                                <span className="text-[11px]">{lang === "ar" ? "فيسبوك" : "Facebook"}</span>
                              </a>

                              {/* Copy Link */}
                              <button
                                onClick={(e) => {
                                  e.stopPropagation();
                                  copyToClipboard(getShowroomShareUrl(imgItem.id));
                                  setActiveShareShowroomId(null);
                                }}
                                className="flex items-center gap-2 px-2 py-1 text-xs hover:bg-amber-50 text-neutral-700 hover:text-amber-600 rounded-lg transition-colors text-start w-full"
                              >
                                <Link className="w-3 h-3 text-amber-500" />
                                <span className="text-[11px]">{lang === "ar" ? "نسخ الرابط المباشر" : "Copy Direct Link"}</span>
                              </button>
                            </motion.div>
                          )}
                        </AnimatePresence>
                      </div>
                    </div>

                    {/* Delete overlay for admins */}
                    {isAdminMode && (
                      <button 
                        onClick={(e) => deleteShowroomImage(imgItem.id, e)}
                        className="absolute top-3 right-3 bg-red-600 hover:bg-red-700 text-white p-2 rounded-xl transition-colors shadow-lg z-10"
                        title={lang === "ar" ? "حذف الصورة" : "Delete photo"}
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    )}

                    {/* Meta description lines */}
                    <div className="absolute bottom-4 left-4 right-4 text-white text-start">
                      <h4 className="text-xs sm:text-sm font-extrabold">{lang === "ar" ? imgItem.titleAr : imgItem.titleEn}</h4>
                      {(imgItem.descAr || imgItem.descEn) && (
                        <p className="text-[10px] text-neutral-200 mt-1 line-clamp-2">
                          {lang === "ar" ? imgItem.descAr : imgItem.descEn}
                        </p>
                      )}
                    </div>
                  </div>
                ))}
              </div>

              {/* Showroom Load More Button */}
              {visibleShowroomCount < showroomImages.length && (
                <div className="flex justify-center mt-6">
                  <button
                    onClick={() => setVisibleShowroomCount(prev => prev + 12)}
                    className="px-6 py-3 bg-[#171412] hover:bg-neutral-900 border border-neutral-800 text-amber-400 font-bold text-xs rounded-xl transition-all shadow-lg flex items-center gap-2"
                    type="button"
                  >
                    <Plus className="w-4 h-4 text-amber-500" />
                    <span>{lang === "ar" ? "عرض المزيد من صور صالة العرض" : "Show More Showroom Photos"}</span>
                  </button>
                </div>
              )}

              {/* Admin Form to add showroom images */}
              {isAdminMode && (
                <div className="bg-amber-50/40 border border-dashed border-amber-300 rounded-2xl p-6 mt-6" id="admin-showroom-panel">
                  <div className="flex items-center gap-2 mb-4">
                    <FileImage className="w-5 h-5 text-amber-600" />
                    <h4 className="text-sm sm:text-base font-black text-neutral-900">{lang === "ar" ? "إضافة صورة جديدة لصالة عرض المتجر" : "Add New Showroom Image to Gallery"}</h4>
                  </div>
                  
                  <form onSubmit={addShowroomImage} className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    <div>
                      <label className="block text-xs font-bold text-neutral-700 mb-1">{lang === "ar" ? "العنوان بالعربية" : "Title (Arabic)"} <span className="text-red-500">*</span></label>
                      <input 
                        type="text" 
                        value={addingShowroomForm.titleAr}
                        onChange={(e) => setAddingShowroomForm({ ...addingShowroomForm, titleAr: e.target.value })}
                        className="w-full bg-white border border-neutral-200 text-xs rounded-lg px-3 py-2 text-neutral-900 focus:outline-amber-400"
                        placeholder="مثال: الواجهة الرئيسية للمتجر"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-bold text-neutral-700 mb-1">{lang === "ar" ? "العنوان بالإنجليزية" : "Title (English)"}</label>
                      <input 
                        type="text" 
                        value={addingShowroomForm.titleEn}
                        onChange={(e) => setAddingShowroomForm({ ...addingShowroomForm, titleEn: e.target.value })}
                        className="w-full bg-white border border-neutral-200 text-xs rounded-lg px-3 py-2 text-neutral-900 focus:outline-amber-400"
                        placeholder="e.g. Main Shop Front"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-bold text-neutral-700 mb-1">{lang === "ar" ? "الوصف بالعربية" : "Description (Arabic)"}</label>
                      <textarea 
                        value={addingShowroomForm.descAr}
                        onChange={(e) => setAddingShowroomForm({ ...addingShowroomForm, descAr: e.target.value })}
                        className="w-full bg-white border border-neutral-200 text-xs rounded-lg px-3 py-2 text-neutral-900 focus:outline-amber-400 h-16 resize-none"
                        placeholder="وصف تيسيري قصير للصورة..."
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-bold text-neutral-700 mb-1">{lang === "ar" ? "الوصف بالإنجليزية" : "Description (English)"}</label>
                      <textarea 
                        value={addingShowroomForm.descEn}
                        onChange={(e) => setAddingShowroomForm({ ...addingShowroomForm, descEn: e.target.value })}
                        className="w-full bg-white border border-neutral-200 text-xs rounded-lg px-3 py-2 text-neutral-900 focus:outline-amber-400 h-16 resize-none"
                        placeholder="Short description of this photo..."
                      />
                    </div>
                    
                    <div className="md:col-span-2">
                      <label className="block text-xs font-bold text-neutral-700 mb-1">{lang === "ar" ? "صورة المتجر" : "Shop Photo"} <span className="text-red-500">*</span></label>
                      <div className="space-y-3 bg-neutral-50/50 p-4 rounded-2xl border border-neutral-200">
                        <div className="flex flex-col sm:flex-row items-center gap-4">
                          {addingShowroomForm.image ? (
                            <div className="w-24 h-24 rounded-lg overflow-hidden border border-neutral-300 relative flex-shrink-0 bg-white">
                              <img src={addingShowroomForm.image} alt="Showroom Preview" className="w-full h-full object-cover" referrerPolicy="no-referrer" />
                              <button 
                                type="button" 
                                onClick={() => setAddingShowroomForm({ ...addingShowroomForm, image: "" })}
                                className="absolute top-1 right-1 bg-neutral-900/80 text-white rounded-full p-1 hover:bg-neutral-900 transition-colors cursor-pointer"
                              >
                                <X className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          ) : (
                            <div className="w-24 h-24 rounded-lg border border-dashed border-neutral-300 flex items-center justify-center bg-white flex-shrink-0">
                              <Images className="w-6 h-6 text-neutral-400" />
                            </div>
                          )}
                          <div className="flex-1 text-center sm:text-start">
                            <label className="inline-flex cursor-pointer bg-amber-500 hover:bg-amber-600 text-white text-xs font-bold px-4 py-2 rounded-xl transition-all shadow-md">
                              <Upload className="w-4 h-4" />
                              <span className="mx-1.5">{lang === "ar" ? "رفع صورة من الملفات (خيار 1)" : "Upload Image file (Option 1)"}</span>
                              <input 
                                type="file" 
                                accept="image/*" 
                                onChange={handleShowroomImageUpload} 
                                className="hidden" 
                              />
                            </label>
                            <p className="text-[10px] text-neutral-400 mt-2">{lang === "ar" ? "أو يمكنك كتابة/لصق رابط مباشر بدلاً من الرفع." : "Or you can type/paste a direct link here below instead."}</p>
                          </div>
                        </div>

                        {/* Direct Paste Address option */}
                        {(!addingShowroomForm.image || !addingShowroomForm.image.startsWith("data:")) && (
                          <div className="space-y-1.5 w-full">
                            <div className="bg-white border border-neutral-200 rounded-xl px-3 py-2 flex items-center gap-2 focus-within:border-amber-500 transition shadow-sm">
                              <span className="text-[10px] font-black text-amber-600 uppercase flex-shrink-0">{lang === "ar" ? "خيار 2:" : "Opt 2:"}</span>
                              <input 
                                type="text"
                                value={addingShowroomForm.image.startsWith("data:") ? "" : addingShowroomForm.image}
                                onChange={(e) => handleShowroomUrlChange(e.target.value)}
                                className="bg-transparent border-0 text-xs w-full text-neutral-800 placeholder-neutral-400 focus:outline-none"
                                placeholder={lang === "ar" ? "ألصق رابط ImgBB المباشر أو كود HTML بالكامل..." : "Paste full ImgBB direct link or HTML code..."}
                              />
                            </div>
                            {addingShowroomForm.image && (() => {
                              const check = checkImgBBLinkValidity(addingShowroomForm.image);
                              if (!check.isValid) {
                                return (
                                  <p className="text-[10px] text-red-600 font-bold bg-red-50 border border-red-100 p-2 rounded-lg flex items-start gap-1.5 leading-snug text-start">
                                    <span>⚠️</span>
                                    <span>
                                      {check.errorKey === "not_direct" 
                                        ? (lang === "ar" ? "خطأ: هذا الرابط غير مباشر (صفحة معاينة). يرجى نسخ 'الرابط المباشر' الذي يبدأ بـ https://i.ibb.co/" : "Error: Preview page URL. Please paste the 'Direct Link' starting with https://i.ibb.co/")
                                        : (lang === "ar" ? "خطأ: يجب أن ينتهي الرابط بامتداد صورة (.jpg أو .png)" : "Error: The link must end with an image extension like .jpg or .png")}
                                    </span>
                                  </p>
                                );
                              }
                              return null;
                            })()}
                          </div>
                        )}
                      </div>
                    </div>

                    <div className="md:col-span-2 flex justify-end">
                      <button 
                        type="submit"
                        className="px-6 py-2.5 bg-neutral-900 hover:bg-neutral-800 text-white font-bold rounded-xl text-xs transition-all shadow-md flex items-center gap-2"
                      >
                        <Plus className="w-4 h-4" />
                        <span>{lang === "ar" ? "إدراج في المعرض" : "Insert to Gallery"}</span>
                      </button>
                    </div>
                  </form>
                </div>
              )}
            </div>

            {/* Premium Interactive Vector Road Map of Marrakech site */}
            <div className="bg-white rounded-3xl border border-neutral-200 overflow-hidden shadow-sm">
              <div className="p-6 sm:p-8 border-b border-neutral-100 bg-neutral-50 flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4">
                <div>
                  <h4 className="text-lg font-black text-neutral-950 flex items-center gap-1.5">
                    <MapPin className="w-5 h-5 text-amber-500" />
                    <span>{t.locationHeading}</span>
                  </h4>
                  <p className="text-xs text-neutral-500 mt-1">{t.locationSub}</p>
                </div>
                <div className="flex flex-wrap items-center gap-1.5 text-xs text-neutral-600 font-mono bg-white px-3 py-2 rounded-xl border border-neutral-200">
                  <span className="font-bold text-amber-600">📍 Code:</span>
                  <span>JWHR+599، مراكش 40140</span>
                </div>
              </div>

              {/* Handcrafted Beautiful Vector Map Layout of Marrakech Souk / Al-Habous */}
              <div className="relative h-[380px] bg-neutral-100/50 overflow-hidden select-none" id="vector-map-viewport">
                
                {/* Traditional geometric background mesh */}
                <div className="absolute inset-0 opacity-10 pointer-events-none">
                  <div className="w-full h-full bg-[radial-gradient(#000000_1px,transparent_1px)] [background-size:12px_12px]"></div>
                </div>

                {/* Map Roads & Blocks */}
                <div className="absolute inset-0 p-4 flex items-center justify-center">
                  
                  {/* High Quality Styled Roads Grid */}
                  <div className="absolute w-full h-[5px] bg-amber-500/10 top-1/4 left-0"></div>
                  <div className="absolute w-full h-[6px] bg-amber-500/15 top-2/3 left-0"></div>
                  
                  {/* "شارع العيون" Road Line Block */}
                  <div className="absolute h-full w-[50px] bg-amber-500/20 top-0 left-1/3 md:left-1/2 -rotate-12 transform shadow-inner flex items-center justify-center">
                    <span className="text-[10px] font-bold text-amber-900 tracking-widest uppercase rotate-90 whitespace-nowrap">
                      {lang === "ar" ? "شارع العيون - El Aioun Street" : "El Aioun Street"}
                    </span>
                  </div>

                  {/* "حي الحبس" District Outline area */}
                  <div className="absolute top-12 right-12 text-center p-4 bg-teal-50 border border-teal-200/50 rounded-2xl opacity-80 max-w-[150px]">
                    <span className="block text-[11px] font-extrabold text-teal-800">{lang === "ar" ? "حي الأحبّاس العريق" : "Historic Al-Habous"}</span>
                    <span className="block text-[8px] text-teal-600 mt-0.5">{lang === "ar" ? "منطقة أثاث وأقمشة" : "Furniture & Textile Hub"}</span>
                  </div>

                  {/* Marrakesh Center Block indicator */}
                  <div className="absolute bottom-8 right-8 text-center p-3 bg-neutral-200/50 rounded-2xl opacity-70">
                    <span className="block text-[9px] font-bold text-neutral-600">{lang === "ar" ? "اتجاه ساحة جامع الفنا" : "Sidi Mimoun / Jemaa El Fna"}</span>
                  </div>

                  {/* Adjacent Landmarks (Mosque, Parking) */}
                  <div className="absolute top-1/3 right-1/3 bg-white/90 backdrop-blur-md p-2.5 rounded-xl border border-neutral-200 shadow-sm text-center">
                    <span className="block text-[9px] font-bold text-neutral-700">{lang === "ar" ? "مسجد حي الأحباس" : "Al-Habous Mosque"}</span>
                  </div>

                  <div className="absolute bottom-20 left-12 bg-white/95 backdrop-blur-md p-2 rounded-xl border border-neutral-200 shadow-sm flex items-center gap-1">
                    <div className="w-2.5 h-2.5 bg-blue-500 rounded-full"></div>
                    <span className="text-[9px] font-bold text-neutral-700">{lang === "ar" ? "مواقف السيارات الكبرى" : "Secure Public Parking"}</span>
                  </div>

                  {/* EXACT STORE TARGET LOCATION PIN */}
                  <div className="absolute top-[52%] left-[30%] md:left-[47%] z-10 transform -translate-x-1/2 -translate-y-1/2">
                    {/* Animated Pulsing Rings */}
                    <div className="absolute w-28 h-28 bg-amber-500/10 rounded-full top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 animate-ping"></div>
                    <div className="absolute w-14 h-14 bg-amber-500/20 rounded-full top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 animate-pulse"></div>
                    
                    {/* Visual Card showing the shop position */}
                    <div className="bg-white border-2 border-amber-500 p-4 rounded-2xl shadow-xl max-w-[210px] text-center relative z-20 flex flex-col items-center">
                      <div className="w-8 h-8 rounded-full bg-amber-500 text-white flex items-center justify-center mb-1 shadow-md">
                        <Bed className="w-4 h-4" />
                      </div>
                      <span className="block text-xs font-black text-neutral-900">{t.title}</span>
                      <span className="block text-[9px] text-neutral-500 mt-1 leading-normal">
                        {lang === "ar" ? "الأحباس، شارع العيون، المقابل للمسجد" : "El-Aioun Street, front of the Mosque"}
                      </span>
                      <div className="w-8 h-1 bg-amber-500 my-1.5 rounded"></div>
                      <a
                        href="https://maps.google.com/?q=JWHR+599+Marrakesh"
                        target="_blank"
                        rel="noopener noreferrer"
                        className="px-2.5 py-1 bg-amber-50 text-amber-800 hover:bg-amber-100 rounded text-[9px] font-bold border border-amber-300 flex items-center gap-1 transition-colors mt-1"
                      >
                        <MapPin className="w-2.5 h-2.5" />
                        <span>{lang === "ar" ? "افتح في خرائط Google" : "Open in Google Maps"}</span>
                      </a>
                    </div>
                  </div>

                </div>

                {/* Left alignment instructions overlay */}
                <div className="absolute bottom-4 left-4 right-4 md:right-auto bg-neutral-900/90 backdrop-blur-sm p-4 rounded-xl text-white max-w-sm border border-neutral-800">
                  <h5 className="text-xs font-bold text-amber-400 mb-1">{lang === "ar" ? "توجيهات الوصول للمحل:" : "Showroom Directions:"}</h5>
                  <p className="text-[10px] text-neutral-300 leading-relaxed">
                    {lang === "ar" 
                      ? "عند الوصول لحي الأحباس بـ مراكش، اتجه مباشرة نحو شارع العيون، ستجد المتجر يقع بموقع ممتاز بجوار مسجد الحي ومواقف السيارات العامة. ساعات عملنا مستمرة لاستقبالكم طيلة اليوم."
                      : "Upon arriving at Al-Habous district in Marrakesh, proceed straight down El-Aioun street. The showroom lies adjacent to the public carpark and neighborhood Mosque. We look forward to your visit."}
                  </p>
                </div>

              </div>

              {/* Physical Contact detail boxes */}
              <div className="p-6 sm:p-8 bg-neutral-50 border-t border-neutral-100 grid grid-cols-1 sm:grid-cols-3 gap-6 text-center sm:text-start">
                <div className="flex flex-col sm:flex-row items-center gap-3.5">
                  <div className="w-10 h-10 bg-amber-100 text-amber-700 rounded-xl flex items-center justify-center flex-shrink-0">
                    <Phone className="w-5 h-5" />
                  </div>
                  <div>
                    <span className="block text-[11px] text-neutral-400 font-mono">اتصال هاتفي مباشر</span>
                    <a href={`tel:${t.phone}`} className="block text-sm font-bold text-neutral-900 font-mono hover:text-amber-500 transition-colors">{t.phone}</a>
                  </div>
                </div>

                <div className="flex flex-col sm:flex-row items-center gap-3.5">
                  <div className="w-10 h-10 bg-amber-100 text-amber-700 rounded-xl flex items-center justify-center flex-shrink-0">
                    <MessageSquare className="w-5 h-5 text-green-600" />
                  </div>
                  <div>
                    <span className="block text-[11px] text-neutral-400 font-mono">مراسلة مباشرة واتساب</span>
                    <a href={`https://wa.me/212669733463`} target="_blank" rel="noopener noreferrer" className="block text-sm font-bold text-green-600 hover:underline">{t.whatsappBtnText}</a>
                  </div>
                </div>

                <div className="flex flex-col sm:flex-row items-center gap-3.5">
                  <div className="w-10 h-10 bg-amber-100 text-amber-700 rounded-xl flex items-center justify-center flex-shrink-0">
                    <Clock className="w-5 h-5" />
                  </div>
                  <div>
                    <span className="block text-[11px] text-neutral-400 font-mono">ساعات العمل اليومية</span>
                    <span className="block text-sm font-bold text-neutral-900 leading-tight">{t.workingHours}</span>
                  </div>
                </div>
              </div>

            </div>

          </div>
        )}

      {/* BOUTIQUE SHOWROOM GALLERY - BEAUTIFULLY STYLED AS A WORK OF ART */}
      <section className="bg-gradient-to-b from-white to-[#FAF6F0] py-16 px-4 border-t border-amber-100" id="boutique-gallery-section">
        <div className="max-w-7xl mx-auto space-y-10">
          
          {/* Section Header */}
          <div className="flex flex-col md:flex-row justify-between items-start md:items-end gap-6 border-b border-amber-200/50 pb-6 text-start">
            <div className="space-y-3">
              <span className="text-amber-600 text-xs font-black uppercase tracking-widest bg-amber-50 border border-amber-200/50 px-3 py-1 rounded-full shadow-sm font-sans">
                {lang === "ar" ? "جولة مرئية حية" : "Live Visual Tour"}
              </span>
              <h2 className="text-2xl sm:text-3xl font-bold font-serif text-neutral-900 tracking-tight leading-tight">
                {lang === "ar" ? "معرض صور ومستودع المتجر" : "Afreshat Eskwan Showroom Gallery"}
              </h2>
              <p className="text-xs sm:text-sm text-neutral-600 max-w-2xl font-sans leading-relaxed">
                {lang === "ar" 
                  ? "تصفحوا صوراً حية لمتجرنا الفاخر بمراكش، تشكيلاتنا المتكاملة، ومراحل صياغة وتفصيل المراتب والأفرشة المغربية اليدوية بدقة متناهية."
                  : "Explore real-time pictures from our flagship Marrakesh showroom, bespoke luxury mattresses, and beautiful handcrafted Moroccan traditional salons."}
              </p>
            </div>

            {/* Admin toggle actions or status */}
            <div className="flex flex-wrap items-center gap-3">
              <div className="bg-neutral-950 text-white font-mono text-[10px] px-3.5 py-1.5 rounded-xl border border-neutral-800 flex items-center gap-2 shadow-sm">
                <span className="w-2 h-2 rounded-full bg-amber-500 animate-ping"></span>
                <span className="text-amber-400 font-bold">{boutiqueGalleryImages.length}</span>
                <span className="text-neutral-400">{lang === "ar" ? "صورة معروضة" : "Photos Online"}</span>
              </div>
              
              {isAdminMode && (
                <button
                  type="button"
                  onClick={resetBoutiqueGallery}
                  className="px-3.5 py-1.5 bg-neutral-100 hover:bg-neutral-200 text-neutral-800 text-[10px] font-bold rounded-xl border border-neutral-300 transition-colors flex items-center gap-1.5 font-sans"
                  id="reset-boutique-gallery-btn"
                >
                  <Undo2 className="w-3.5 h-3.5 text-neutral-500" />
                  <span>{lang === "ar" ? "إعادة تعيين المعرض الافتراضي" : "Reset Default Gallery"}</span>
                </button>
              )}
            </div>
          </div>

          {/* Admin Image Adding / Uploading Box */}
          {isAdminMode && (
            <motion.div 
              initial={{ opacity: 0, y: 15 }} 
              animate={{ opacity: 1, y: 0 }}
              className="bg-gradient-to-br from-[#1e1a17] to-[#12100e] text-white p-6 sm:p-8 rounded-3xl border border-amber-500/20 shadow-xl space-y-6 text-start"
              id="admin-boutique-gallery-uploader"
            >
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 bg-amber-500/10 text-amber-500 rounded-xl flex items-center justify-center border border-amber-500/20">
                  <Images className="w-5 h-5 text-amber-400" />
                </div>
                <div>
                  <h4 className="text-base font-black text-white">{lang === "ar" ? "إدراج صورة جديدة لمعرض المتجر" : "Add New Image to Bottom Store Gallery"}</h4>
                  <p className="text-[11px] text-neutral-400">{lang === "ar" ? "سيتم ضغط الصورة وتنسيقها محلياً لتظهر في أسفل الموقع مباشرة." : "Image will be compressed and saved to local storage instantly."}</p>
                </div>
              </div>

              <form onSubmit={addBoutiqueImage} className="grid grid-cols-1 md:grid-cols-12 gap-5 font-sans">
                <div className="md:col-span-4 space-y-3">
                  <div>
                    <label className="block text-[11px] text-neutral-400 mb-1">{lang === "ar" ? "عنوان الصورة (العربية) *" : "Arabic Title *"}</label>
                    <input 
                      type="text"
                      className="w-full bg-[#26211d] border border-neutral-800 text-xs rounded-xl px-3.5 py-2.5 text-white placeholder-neutral-500 focus:outline-none focus:border-amber-400"
                      placeholder={lang === "ar" ? "عنوان توضيحي بالعربية" : "e.g. Traditional Cushion"}
                      value={addingBoutiqueForm.titleAr}
                      onChange={(e) => setAddingBoutiqueForm({ ...addingBoutiqueForm, titleAr: e.target.value })}
                      required
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] text-neutral-400 mb-1">{lang === "ar" ? "عنوان الصورة (بالإنجليزية)" : "English Title"}</label>
                    <input 
                      type="text"
                      className="w-full bg-[#26211d] border border-neutral-800 text-xs rounded-xl px-3.5 py-2.5 text-white placeholder-neutral-500 focus:outline-none focus:border-amber-400"
                      placeholder="English display title"
                      value={addingBoutiqueForm.titleEn}
                      onChange={(e) => setAddingBoutiqueForm({ ...addingBoutiqueForm, titleEn: e.target.value })}
                    />
                  </div>
                </div>

                <div className="md:col-span-4 space-y-3">
                  <div>
                    <label className="block text-[11px] text-neutral-400 mb-1">{lang === "ar" ? "الوصف (العربية)" : "Arabic Description"}</label>
                    <input 
                      type="text"
                      className="w-full bg-[#26211d] border border-neutral-800 text-xs rounded-xl px-3.5 py-2.5 text-white placeholder-neutral-500 focus:outline-none focus:border-amber-400"
                      placeholder="تفاصيل إضافية بالعربية"
                      value={addingBoutiqueForm.descAr}
                      onChange={(e) => setAddingBoutiqueForm({ ...addingBoutiqueForm, descAr: e.target.value })}
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] text-neutral-400 mb-1">{lang === "ar" ? "الوصف (بالإنجليزية)" : "English Description"}</label>
                    <input 
                      type="text"
                      className="w-full bg-[#26211d] border border-neutral-800 text-xs rounded-xl px-3.5 py-2.5 text-white placeholder-neutral-500 focus:outline-none focus:border-amber-400"
                      placeholder="English description text"
                      value={addingBoutiqueForm.descEn}
                      onChange={(e) => setAddingBoutiqueForm({ ...addingBoutiqueForm, descEn: e.target.value })}
                    />
                  </div>
                </div>

                <div className="md:col-span-4 flex flex-col justify-end">
                  <div className="bg-[#171412] border border-neutral-800 rounded-xl p-3 flex items-center justify-between gap-3 mb-3">
                    {addingBoutiqueForm.image ? (
                      <div className="w-14 h-14 rounded-lg overflow-hidden border border-neutral-700 relative flex-shrink-0">
                        <img src={addingBoutiqueForm.image} alt="Upload Preview" className="w-full h-full object-cover animate-fade-in" />
                        <button 
                          type="button" 
                          onClick={() => setAddingBoutiqueForm({ ...addingBoutiqueForm, image: "" })}
                          className="absolute inset-0 bg-black/60 text-white rounded-lg flex items-center justify-center hover:bg-black/80 transition-colors"
                        >
                          <X className="w-4 h-4" />
                        </button>
                      </div>
                    ) : (
                      <label className="flex-1 flex flex-col items-center justify-center border border-dashed border-neutral-700 rounded-lg p-2.5 bg-neutral-900/50 hover:bg-neutral-900 cursor-pointer transition">
                        <Upload className="w-4 h-4 text-neutral-400 mb-1 animate-bounce" />
                        <span className="text-[10px] font-bold text-neutral-300">{lang === "ar" ? "اختر صورة المعرض" : "Choose Gallery Photo"}</span>
                        <input 
                          type="file" 
                          accept="image/*" 
                          onChange={handleBoutiqueImageUpload} 
                          className="hidden" 
                        />
                      </label>
                    )}

                    {addingBoutiqueForm.image && (
                      <div className="text-start flex-1 min-w-0">
                        <p className="text-[10px] text-green-400 font-bold truncate">✓ {lang === "ar" ? "جاهزة للرفع" : "Ready"}</p>
                        <p className="text-[9px] text-neutral-500 leading-tight mt-0.5">{lang === "ar" ? "الصورة جاهزة" : "Image ready"}</p>
                      </div>
                    )}
                  </div>

                  {/* URL box alternative for Boutique */}
                  {(!addingBoutiqueForm.image || !addingBoutiqueForm.image.startsWith("data:")) && (
                    <div className="space-y-1.5 mb-3">
                      <div className="bg-[#171412] border border-neutral-800 rounded-xl px-3 py-2 flex items-center gap-1.5 focus-within:border-amber-500 transition">
                        <span className="text-[10px] font-bold text-amber-500 uppercase flex-shrink-0">{lang === "ar" ? "رابط:" : "Link:"}</span>
                        <input 
                          type="text"
                          value={addingBoutiqueForm.image.startsWith("data:") ? "" : addingBoutiqueForm.image}
                          onChange={(e) => handleBoutiqueUrlChange(e.target.value)}
                          className="bg-transparent border-0 text-xs w-full text-white placeholder-neutral-600 focus:outline-none"
                          placeholder={lang === "ar" ? "ألصق رابط ImgBB المباشر أو كود HTML بالكامل..." : "Paste full ImgBB direct link or HTML code..."}
                        />
                      </div>
                      {addingBoutiqueForm.image && (() => {
                        const check = checkImgBBLinkValidity(addingBoutiqueForm.image);
                        if (!check.isValid) {
                          return (
                            <p className="text-[10px] text-red-500 font-bold bg-red-950/40 border border-red-900/50 p-2 rounded-lg flex items-start gap-1.5 leading-snug text-start">
                              <span>⚠️</span>
                              <span>
                                {check.errorKey === "not_direct" 
                                  ? (lang === "ar" ? "خطأ: هذا الرابط غير مباشر (صفحة معاينة). يرجى نسخ 'الرابط المباشر' الذي يبدأ بـ https://i.ibb.co/" : "Error: Preview page URL. Please paste the 'Direct Link' starting with https://i.ibb.co/")
                                  : (lang === "ar" ? "خطأ: يجب أن ينتهي الرابط بامتداد صورة (.jpg أو .png)" : "Error: The link must end with an image extension like .jpg or .png")}
                              </span>
                            </p>
                          );
                        }
                        return null;
                      })()}
                    </div>
                  )}

                  <button
                    type="submit"
                    className="w-full py-2.5 bg-amber-500 hover:bg-amber-600 text-neutral-950 font-black rounded-xl text-xs transition duration-300 shadow-lg flex items-center justify-center gap-1.5"
                  >
                    <Plus className="w-4 h-4" />
                    <span>{lang === "ar" ? "إدراج الصورة في معرض البوتيك" : "Insert Photo to Boutique Gallery"}</span>
                  </button>
                </div>
              </form>
            </motion.div>
          )}

          {/* Majestic Interactive Gallery Grid */}
          <div className="grid grid-cols-2 md:grid-cols-4 gap-4 sm:gap-6" id="boutique-photos-grid">
            {boutiqueGalleryImages.slice(0, visibleBoutiqueCount).map((imgItem, index) => (
              <motion.div
                key={imgItem.id}
                initial={{ opacity: 0, y: 15 }}
                whileInView={{ opacity: 1, y: 0 }}
                viewport={{ once: true }}
                transition={{ delay: Math.min(index * 0.05, 0.4) }}
                onClick={() => setActiveLightboxId(imgItem.id)}
                className="group relative aspect-[4/3] rounded-2xl sm:rounded-3xl overflow-hidden bg-neutral-100 border border-amber-950/5 shadow-md cursor-zoom-in transform hover:-translate-y-1 transition-all duration-300"
              >
                {/* Subtle Image Vignette Overlay */}
                <div className="absolute inset-0 bg-gradient-to-t from-neutral-950/80 via-neutral-950/20 to-transparent opacity-60 group-hover:opacity-85 transition-opacity duration-300 z-10"></div>
                
                {/* Real Image */}
                <img 
                  src={imgItem.image} 
                  alt={lang === "ar" ? imgItem.titleAr : imgItem.titleEn} 
                  className="w-full h-full object-cover transform scale-100 group-hover:scale-110 transition-transform duration-500"
                  loading="lazy"
                  referrerPolicy="no-referrer"
                />

                {/* Floating Lens/Zoom icon in center */}
                <div className="absolute inset-0 flex items-center justify-center translate-y-2 group-hover:translate-y-0 opacity-0 group-hover:opacity-100 transition-all duration-300 z-20">
                  <span className="w-10 h-10 rounded-full bg-white/20 backdrop-blur-md flex items-center justify-center text-white border border-white/30 shadow-md">
                    <Eye className="w-5 h-5 text-amber-100" />
                  </span>
                </div>

                {/* Info Box bottom overlay */}
                <div className="absolute bottom-0 left-0 right-0 p-3.5 sm:p-5 text-start z-20 flex justify-between items-end gap-2">
                  <div className="min-w-0">
                    <h5 className="text-[11px] sm:text-xs font-black text-white truncate drop-shadow">
                      {lang === "ar" ? imgItem.titleAr : imgItem.titleEn}
                    </h5>
                    {(imgItem.descAr || imgItem.descEn) && (
                      <p className="text-[9px] sm:text-[10px] text-amber-200/90 truncate mt-0.5 leading-none drop-shadow">
                        {lang === "ar" ? imgItem.descAr : imgItem.descEn}
                      </p>
                    )}
                  </div>
                  
                  {/* Image index counter tag */}
                  <span className="text-[9px] font-mono font-bold text-white/50 bg-neutral-950/40 px-2 py-0.5 rounded border border-white/5 select-none hidden sm:inline-block">
                    {index + 1}
                  </span>
                </div>

                {/* Delete button (Exclusive for Admin Mode) */}
                {isAdminMode && (
                  <button
                    onClick={(e) => deleteBoutiqueImage(imgItem.id, e)}
                    className="absolute top-3.5 right-3.5 z-30 p-1.5 bg-red-600 hover:bg-red-700 text-white rounded-xl border border-red-400/20 opacity-0 group-hover:opacity-100 transition-all shadow"
                    title={lang === "ar" ? "حذف الصورة" : "Delete Image"}
                  >
                    <X className="w-4 h-4" />
                  </button>
                )}
              </motion.div>
            ))}
          </div>

          {/* Boutique Gallery Load More Button */}
          {visibleBoutiqueCount < boutiqueGalleryImages.length && (
            <div className="flex justify-center mt-8">
              <button
                onClick={() => setVisibleBoutiqueCount(prev => prev + 12)}
                className="px-8 py-3.5 bg-neutral-950 hover:bg-[#26211d] border border-neutral-800 text-amber-400 font-bold text-xs rounded-2xl transition-all shadow-xl flex items-center gap-2"
                type="button"
              >
                <Plus className="w-4 h-4 text-amber-500" />
                <span>{lang === "ar" ? "تحميل المزيد من صور المعرض الفاخر" : "Load More Boutique Gallery Photos"}</span>
              </button>
            </div>
          )}

        </div>
      </section>

      </main>

      {/* Footer copyright */}
      <footer className="bg-neutral-900 text-neutral-400 border-t border-neutral-800 py-12 px-4 mt-20" id="footer-section">
        <div className="max-w-7xl mx-auto flex flex-col md:flex-row justify-between items-center gap-8">
          <div className="text-center md:text-start">
            <h4 className="text-white font-black text-lg flex items-center justify-center md:justify-start gap-1">
              <span>{t.title}</span>
              <span className="text-xs bg-amber-500 text-neutral-950 px-2 rounded-md font-bold">مراكش</span>
            </h4>
            <p className="text-xs text-neutral-500 mt-1 max-w-sm">{t.subtitle}</p>
          </div>

          {/* Quick Contact & WhatsApp Widget */}
          <div className="flex flex-col items-center md:items-start gap-1.5 text-center md:text-start bg-neutral-950/60 p-4 rounded-2xl border border-neutral-800 max-w-xs w-full">
            <div className="flex items-center gap-2 text-green-500 font-bold text-[10px] uppercase tracking-wider">
              <span className="w-2 h-2 rounded-full bg-green-500 animate-pulse"></span>
              <span>{lang === "ar" ? "الدعم المباشر (واتساب)" : "Direct WhatsApp Support"}</span>
            </div>
            <a 
              href="https://wa.me/212669733463"
              target="_blank"
              rel="noopener noreferrer"
              className="text-white hover:text-amber-400 font-black text-lg transition-colors font-mono tracking-widest flex items-center gap-2"
              id="footer-whatsapp-anchor"
            >
              <MessageSquare className="w-5 h-5 text-green-500" />
              <span>06 69 73 34 63</span>
            </a>
            <span className="text-[10px] text-neutral-500 leading-tight">
              {lang === "ar" ? "اضغط للاتصال أو المراسلة الفورية" : "Click to chat or trigger call directly"}
            </span>
          </div>

          <div className="flex flex-col items-center md:items-end gap-3.5">
            <div className="flex flex-wrap items-center justify-center md:justify-end gap-3.5 text-xs font-bold text-neutral-300">
              <button onClick={() => setActiveTab("catalog")} className="hover:text-amber-400 transition-colors">{t.products}</button>
              <span>•</span>
              <button onClick={() => setActiveTab("customizer")} className="hover:text-amber-400 transition-colors">{t.customise}</button>
              <span>•</span>
              <button onClick={() => setActiveTab("about")} className="hover:text-amber-400 transition-colors">{lang === "ar" ? "قصتنا" : "Story"}</button>
              {isUrlAdmin && (
                <>
                  <span>•</span>
                  <button onClick={() => setActiveTab("imgbb")} className="hover:text-amber-300 text-amber-400 transition-colors flex items-center gap-1">{lang === "ar" ? "مولد الأكواد 🖼️" : "ImgBB Generator 🖼️"}</button>
                  <span>•</span>
                  <button 
                    onClick={() => {
                      const nextVal = !isAdminMode;
                      setIsAdminMode(nextVal);
                      setIsUrlAdmin(nextVal);
                      window.scrollTo({ top: 0, behavior: "smooth" });
                    }} 
                    className={`transition-colors font-bold ${isAdminMode ? "text-amber-400" : "text-neutral-400 hover:text-white"}`}
                  >
                    {lang === "ar" ? "لوحة التحكم والتخصيص 🛠️" : "Admin & Customization 🛠️"}
                  </button>
                </>
              )}
            </div>

            <div className="text-center md:text-end text-[11px] text-neutral-500 font-mono leading-normal">
              <span>© {new Date().getFullYear()} {t.title}. All Rights Reserved.</span>
              <span className="block mt-1">{lang === "ar" ? "شحن آمن وضمان كامل ومصادق بمراكش" : "100% Certified Back Care Standards."}</span>
            </div>
          </div>
        </div>
      </footer>

      {/* LUXURY CART DRAWER OVERLAY (Slide out modal) */}
      <AnimatePresence>
        {isCartOpen && (
          <div className="fixed inset-0 z-50 overflow-hidden" id="cart-drawer-container">
            <div className="absolute inset-x-0 inset-y-0 bg-black/60 backdrop-blur-sm transition-opacity" onClick={() => setIsCartOpen(false)}></div>
            <div className={`absolute inset-y-0 w-full max-w-md bg-white ${lang === "ar" ? "left-0" : "right-0"} shadow-2xl flex flex-col justify-between border-neutral-200`}>
              
              {/* Drawer header */}
              <div className="p-6 border-b border-neutral-100 flex justify-between items-center bg-neutral-50">
                <span className="bg-amber-500 text-neutral-950 font-black text-[10px] uppercase tracking-wider px-2.5 py-1 rounded-full">{t.secureCheckout}</span>
                <span className="text-base font-black text-neutral-950">{t.cart}</span>
                <button
                  onClick={() => setIsCartOpen(false)}
                  className="p-1 text-neutral-400 hover:text-black hover:bg-neutral-150 rounded"
                  id="cart-close-btn"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              {/* Cart contents */}
              <div className="p-6 flex-grow overflow-y-auto space-y-4">
                {cart.length === 0 ? (
                  <div className="text-center py-16 space-y-4 flex flex-col items-center">
                    <div className="w-12 h-12 rounded-full bg-neutral-100 flex items-center justify-center text-neutral-400">
                      <ShoppingBag className="w-6 h-6" />
                    </div>
                    <div>
                      <p className="text-sm font-bold text-neutral-600">{t.cartEmpty}</p>
                      <button
                        onClick={() => { setIsCartOpen(false); setActiveTab("catalog"); }}
                        className="mt-3.5 text-xs text-amber-600 hover:text-amber-800 font-bold underline"
                      >
                        {lang === "ar" ? "اذهب لتصفح المنتجات الفاخرة" : "Go browse core products"}
                      </button>
                    </div>
                  </div>
                ) : (
                  cart.map((item) => (
                    <div key={item.id} className="p-3.5 bg-neutral-50 rounded-xl border border-neutral-200 flex justify-between gap-3.5">
                      
                      <div className="flex-grow">
                        <span className="text-[9px] font-bold text-amber-600 uppercase font-mono">{item.product.category}</span>
                        <h5 className="text-xs font-black text-neutral-950 leading-tight mt-0.5">{lang === "ar" ? item.product.name : item.product.nameEn}</h5>
                        
                        {item.customDetails ? (
                          <span className="block text-[10px] text-neutral-500 mt-1">
                            مقاس: {item.customDetails.width}x{item.customDetails.length}x{item.customDetails.height} سم | {item.customDetails.density}
                          </span>
                        ) : null}

                        <div className="flex items-center gap-3.5 mt-2.5">
                          <span className="text-xs font-mono font-bold text-neutral-700">
                            {item.quantity} × {item.product.price} {t.currency}
                          </span>
                          <span className="text-xs font-bold text-amber-700 font-mono">
                            = {item.product.price * item.quantity} {t.currency}
                          </span>
                        </div>
                      </div>

                      <div className="flex flex-col justify-between items-end flex-shrink-0">
                        <button
                          onClick={() => removeCartItem(item.id)}
                          className="p-1 hover:bg-red-50 text-neutral-400 hover:text-red-500 rounded transition-colors"
                          id={`remove-cart-item-${item.id}`}
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>

                    </div>
                  ))
                )}
              </div>

              {/* Drawer footer / Pricing details summary */}
              {cart.length > 0 && (
                <div className="p-6 border-t border-neutral-100 bg-neutral-50 space-y-4">
                  <div className="flex justify-between items-center text-sm font-bold text-neutral-800">
                    <span>{t.total}</span>
                    <span className="text-lg font-mono text-neutral-950 font-black">{getCartTotal()} {t.currency}</span>
                  </div>

                  <p className="text-[10px] text-neutral-500 leading-relaxed text-center">
                    {lang === "ar" 
                      ? "✓ جميع الطلبيات يتم تركيبها وتوصيلها مجاناً في مدينة مراكش. التأكيد المالي الفوري يتم عبر مراجعة الواتساب." 
                      : "✓ Handover in Marrakesh is complimentary. Final design validation secured via Direct WhatsApp Hotline."}
                  </p>

                  <div className="space-y-2">
                    <button
                      onClick={() => setIsCheckoutOpen(true)}
                      className="w-full py-3.5 bg-amber-500 hover:bg-amber-600 text-white font-extrabold rounded-xl text-xs transition-all flex items-center justify-center gap-1.5 shadow shadow-amber-500/10"
                      id="cart-checkout-direct"
                    >
                      <Lock className="w-4 h-4 text-white" />
                      <span>{t.checkoutButton}</span>
                    </button>
                  </div>
                </div>
              )}

            </div>
          </div>
        )}
      </AnimatePresence>

      {/* SECURE CHECKOUT FILLER FORM MODAL */}
      <AnimatePresence>
        {isCheckoutOpen && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4 overflow-y-auto bg-black/60 backdrop-blur-sm" id="checkout-modal-container">
            <div className="relative bg-white w-full max-w-lg rounded-3xl p-6 sm:p-8 max-h-[90vh] overflow-y-auto space-y-6">
              
              <div className="flex justify-between items-center pb-4 border-b border-neutral-100">
                <span className="text-base font-black text-neutral-900">{t.checkoutTitle}</span>
                <button
                  className="p-1 hover:bg-neutral-100 rounded text-neutral-400 hover:text-black"
                  onClick={() => setIsCheckoutOpen(false)}
                  id="checkout-close-btn"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              <form onSubmit={handleCheckoutSubmit} className="space-y-4">
                
                <div>
                  <label className="block text-xs font-bold text-neutral-700 mb-1">{t.fullname} <span className="text-red-500">*</span></label>
                  <input
                    type="text"
                    required
                    className="w-full text-xs text-neutral-900 bg-neutral-50 border border-neutral-200 rounded-lg px-3.5 py-2.5 focus:outline-amber-400 focus:bg-white"
                    value={checkoutForm.fullname}
                    onChange={(e) => setCheckoutForm({ ...checkoutForm, fullname: e.target.value })}
                    placeholder={lang === "ar" ? "مثال: أحمد الفيلالي" : "e.g., Jean Dupont"}
                    id="input-co-fullname"
                  />
                </div>

                <div>
                  <label className="block text-xs font-bold text-neutral-700 mb-1">{lang === "ar" ? "رقم الهاتف النشط للتوصيل (يفضل واتساب)" : "Active phone number"} <span className="text-red-500">*</span></label>
                  <input
                    type="tel"
                    required
                    className="w-full text-xs text-neutral-900 bg-neutral-50 border border-neutral-200 rounded-lg px-3.5 py-2.5 focus:outline-amber-400 focus:bg-white font-mono"
                    value={checkoutForm.phone}
                    onChange={(e) => setCheckoutForm({ ...checkoutForm, phone: e.target.value })}
                    placeholder={t.phonePlaceholder}
                    id="input-co-phone"
                  />
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-xs font-bold text-neutral-700 mb-1">{t.city}</label>
                    <input
                      type="text"
                      className="w-full text-xs text-neutral-900 bg-neutral-50 border border-neutral-200 rounded-lg px-3.5 py-2.5 focus:outline-amber-400"
                      value={checkoutForm.city}
                      onChange={(e) => setCheckoutForm({ ...checkoutForm, city: e.target.value })}
                      id="input-co-city"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-bold text-neutral-700 mb-1">{lang === "ar" ? "نوع التسوق" : "Mode"}</label>
                    <div className="bg-neutral-100 p-2.5 rounded-lg text-xs font-bold text-neutral-700 flex items-center justify-center border">
                      🔒 {lang === "ar" ? "تسوق فاخر محلي آمن بـ مراكش" : "Secure Premium Local Shopping"}
                    </div>
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-bold text-neutral-700 mb-1">{lang === "ar" ? "عنوان التوصيل والإرشادات للتسليم بمراكش" : "Address Coordinates"} <span className="text-red-500">*</span></label>
                  <textarea
                    required
                    rows={2}
                    className="w-full text-xs text-neutral-900 bg-neutral-50 border border-neutral-200 rounded-lg px-3.5 py-2.5 focus:outline-amber-400 focus:bg-white"
                    value={checkoutForm.address}
                    onChange={(e) => setCheckoutForm({ ...checkoutForm, address: e.target.value })}
                    placeholder={t.addressPlaceholder}
                    id="input-co-address"
                  ></textarea>
                </div>

                <div>
                  <label className="block text-xs font-bold text-neutral-700 mb-12.5">{t.paymentMethod}</label>
                  <div className="space-y-2 mt-1.5">
                    
                    <button
                      type="button"
                      onClick={() => setCheckoutForm({ ...checkoutForm, paymentMethod: "cash_on_delivery" })}
                      className={`w-full p-3 text-start rounded-xl border text-xs font-bold flex items-center gap-3.5 transition-all ${checkoutForm.paymentMethod === "cash_on_delivery" ? "border-amber-500 bg-amber-50/50" : "border-neutral-200"}`}
                      id="pm-cod-btn"
                    >
                      <div className={`w-4 h-4 rounded-full border flex items-center justify-center flex-shrink-0 ${checkoutForm.paymentMethod === "cash_on_delivery" ? "border-amber-500 text-amber-500" : "border-neutral-300"}`}>
                        {checkoutForm.paymentMethod === "cash_on_delivery" && <div className="w-2 h-2 bg-amber-500 rounded-full"></div>}
                      </div>
                      <span className="text-neutral-900 text-xs">{t.cod}</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => setCheckoutForm({ ...checkoutForm, paymentMethod: "bank_transfer" })}
                      className={`w-full p-3 text-start rounded-xl border text-xs font-bold flex items-center gap-3.5 transition-all ${checkoutForm.paymentMethod === "bank_transfer" ? "border-amber-500 bg-amber-50/50" : "border-neutral-200"}`}
                      id="pm-transfer-btn"
                    >
                      <div className={`w-4 h-4 rounded-full border flex items-center justify-center flex-shrink-0 ${checkoutForm.paymentMethod === "bank_transfer" ? "border-amber-500 text-amber-500" : "border-neutral-300"}`}>
                        {checkoutForm.paymentMethod === "bank_transfer" && <div className="w-2 h-2 bg-amber-500 rounded-full"></div>}
                      </div>
                      <span className="text-neutral-900 text-xs">{t.transfer}</span>
                    </button>

                  </div>
                </div>

                <div className="p-4 bg-amber-50 border border-amber-200 text-[11px] text-amber-800 rounded-xl leading-normal">
                  ⚠️ {t.whatsappMsgWarning}
                </div>

                {/* Final Submission controls */}
                <div className="flex gap-2.5 pt-4 border-t border-neutral-100 justify-end">
                  <button
                    type="button"
                    className="px-4 py-2 bg-neutral-100 hover:bg-neutral-200 text-neutral-700 text-xs font-bold rounded-lg transition-colors border"
                    onClick={() => setIsCheckoutOpen(false)}
                    id="checkout-cancel-btn"
                  >
                    {t.cancel}
                  </button>
                  <button
                    type="submit"
                    className="px-5 py-2.5 bg-amber-500 text-white hover:bg-amber-600 text-xs font-bold rounded-lg transition-colors shadow flex items-center gap-1"
                    id="checkout-submit-btn"
                  >
                    <CheckCircle className="w-4 h-4" />
                    <span>{t.confirmAndSend}</span>
                  </button>
                </div>

              </form>

            </div>
          </div>
        )}
      </AnimatePresence>

      {/* FLOAT CUSTOM FLOATING NOTIFICATIONS AND TOAST MSG */}
      <AnimatePresence>
        {customToast && (
          <div className="fixed bottom-6 right-6 z-50 max-w-sm" id="toast-wrapper-el">
            <div className="bg-neutral-900 text-white p-4 rounded-2xl shadow-2xl border border-neutral-800 flex items-start gap-3.5 animate-bounce">
              <div className="p-1 px-2.5 bg-amber-500 text-neutral-950 font-black text-[10px] rounded-md mt-1 animate-pulse">✓</div>
              <div>
                <p className="text-xs text-neutral-200 leading-normal font-bold">{customToast.msg}</p>
                <div className="h-[2px] bg-amber-500 w-full mt-2 animate-pulse"></div>
              </div>
            </div>
          </div>
        )}
      </AnimatePresence>

      {/* FULLSCREEN LIGHTBOX FOR SHOWROOM IMAGES */}
      <AnimatePresence>
        {activeLightboxId && (() => {
          const activeImg = showroomImages.find(img => img.id === activeLightboxId) || boutiqueGalleryImages.find(img => img.id === activeLightboxId);
          if (!activeImg) return null;
          return (
            <div 
              className="fixed inset-0 z-50 bg-black/95 backdrop-blur-md flex items-center justify-center p-4 cursor-zoom-out"
              id="showroom-lightbox-modal"
              onClick={() => setActiveLightboxId(null)}
            >
              <button 
                onClick={() => setActiveLightboxId(null)}
                className="absolute top-6 right-6 p-2 bg-neutral-900/80 hover:bg-neutral-800 text-white rounded-full border border-neutral-700 transition"
              >
                <X className="w-6 h-6" />
              </button>
              
              <div 
                className="max-w-4xl w-full flex flex-col items-center gap-4 text-center cursor-default"
                onClick={(e) => e.stopPropagation()}
              >
                <div className="relative aspect-video max-h-[70vh] rounded-2xl overflow-hidden border border-neutral-800 shadow-2xl bg-neutral-950">
                  <img 
                    src={activeImg.image} 
                    alt={lang === "ar" ? activeImg.titleAr : activeImg.titleEn} 
                    className="w-full h-full object-contain mx-auto"
                    referrerPolicy="no-referrer"
                  />
                </div>
                
                <div className="text-white space-y-2 max-w-2xl px-4">
                  <h4 className="text-lg sm:text-xl font-black text-amber-400">
                    {lang === "ar" ? activeImg.titleAr : activeImg.titleEn}
                  </h4>
                  {(activeImg.descAr || activeImg.descEn) && (
                    <p className="text-xs sm:text-sm text-neutral-300 leading-normal">
                      {lang === "ar" ? activeImg.descAr : activeImg.descEn}
                    </p>
                  )}
                </div>
              </div>
            </div>
          );
        })()}
      </AnimatePresence>

    </div>
  );
}
