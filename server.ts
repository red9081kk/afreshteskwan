import express from "express";
import path from "path";
import fs from "fs";
import https from "https";
import { createServer as createViteServer } from "vite";
import { ALL_61_IMAGES } from "./src/galleryData";

const app = express();
const PORT = 3000;

// Setup directories
const DATA_DIR = path.join(process.cwd(), "data");
const UPLOADS_DIR = path.join(process.cwd(), "public", "uploads");

if (!fs.existsSync(DATA_DIR)) {
  fs.mkdirSync(DATA_DIR, { recursive: true });
}
if (!fs.existsSync(UPLOADS_DIR)) {
  fs.mkdirSync(UPLOADS_DIR, { recursive: true });
}

// Default initial data references
const PRODUCTS_FILE = path.join(DATA_DIR, "products.json");
const SHOWROOM_FILE = path.join(DATA_DIR, "showroom.json");
const BOUTIQUE_FILE = path.join(DATA_DIR, "boutique.json");

// Define seed data matches
const INITIAL_PRODUCTS = [
  {
    id: "prod-1",
    name: "مرتبة رويال الطبية الفاخرة",
    nameEn: "Royal Luxury Orthopedic Mattress",
    category: "مراتب",
    categoryEn: "Mattresses",
    description: "مرتبة طبية فائقة الجودة مصممة لدعم العمود الفقري وتوفير راحة مثالية بفضل تقنية النوابض المغلفة والقطن المغربي العضوي الممتاز.",
    descriptionEn: "Premium orthopedic mattress engineered for optimal spinal alignment, featuring pocket springs and organic Moroccan cotton casing.",
    price: 150,
    features: [
      "نوابض مغلفة منفصلة لمنع نقل الحركة",
      "قماش قطني ناعم مضاد للحساسية والبكتيريا",
      "ارتفاع 30 سم لتجربة نوم فندقية خمس نجوم",
      "ضمان ممتد لمدة 10 سنوات"
    ],
    dimensions: "160x200 سم (متوفر بمقاسات أخرى)",
    customizable: true,
    image: "https://i.ibb.co/VcTYCRy4/IMG20260611185719.jpg",
    iconName: "Bed"
  },
  {
    id: "prod-2",
    name: "مرتبة أسكاون سبريم لراحة الظهر",
    nameEn: "Askaoun Supreme Comfort Mattress",
    category: "مراتب",
    categoryEn: "Mattresses",
    description: "مرتبة نوم متوازنة الصلابة تجمع بين الميموري فوم الإيطالي واللاتكس الطبيعي، توفر تهوية ممتازة وراحة عميقة طوال الليل.",
    descriptionEn: "Highly resilient mattress combining Italian memory foam and natural latex, providing superior breathability and deeply restoring sleep.",
    price: 120,
    features: [
      "طبقة ميموري فوم ذكية تتكيف مع حرارة وشكل الجسم",
      "لاتكس طبيعي لمرونة فائقة وتوزيع متساوي للوزن",
      "فتحات تهوية جانبية مستمرة",
      "قماش خارجي من ألياف الخيزران الطبيعية"
    ],
    dimensions: "180x200 سم (متوفر بمقاسات أخرى)",
    customizable: true,
    image: "https://i.ibb.co/8LmQjcK7/IMG20260611185727.jpg",
    iconName: "Layers"
  },
  {
    id: "prod-3",
    name: "طقم وسائد الريش الفندقي الفاخر",
    nameEn: "Premium Hotel Feather Pillows Set",
    category: "وسائد ومستلزمات",
    categoryEn: "Pillows & Accessories",
    description: "طقم من وسادتين محشوتين بريش النعام الطبيعي الناعم والمايكرو فايبر الفاخر لتوفير توازن مذهل لراحة العنق والرأس.",
    descriptionEn: "Set of two pillows filled with luxurious down feathers and premium microfiber for unmatched neck support and sleeping comfort.",
    price: 80,
    features: [
      "حشوة طبيعية 100% معقمة ومغسولة عدة مرات",
      "غطاء داخلي وخارجي من القطن المصري ذو الـ 300 غرزة",
      "مقاومة للانضغاط ومصممة لتدوم طويلاً",
      "ارتفاع قابل للتعديل"
    ],
    dimensions: "50x70 سم",
    customizable: false,
    image: "https://i.ibb.co/MykZrYZZ/IMG20260611190310.jpg",
    iconName: "Moon"
  },
  {
    id: "prod-4",
    name: "طقم صالون مغربي تقليدي كامل (الفراش والمساند)",
    nameEn: "Complete Traditional Moroccan Salon Set",
    category: "أفرشة صالونات",
    categoryEn: "Salon Bedding",
    description: "فراش صالون مغربي فاخر (بوجيج / طلميط) بتطريز مخملي دمشقي فاخر، يشمل الفراش العريض والوسائد المستطيلة والمساند الجانبية الدائرية.",
    descriptionEn: "Exquisite Moroccan Salon mattress (Tlamet) featuring velvet damask embroidery, complete with rectangular pillows and cylindrical headrests.",
    price: 200,
    features: [
      "قماش مغربي ملكي مطرز بالخيوط الذهبية والحرير",
      "إسفنج ذو كثافة عالية (كثافة 33-35 ممتازة للجلسات الطويلة)",
      "غطاء قابل للنزع والغسيل بسهولة وسحابات غير مرئية",
      "تشمل 4 وسائد مريحة ومسند يد دائرية"
    ],
    dimensions: "مترين (تفصيل حسب رغبتكم بالسنتمتر)",
    customizable: true,
    image: "https://i.ibb.co/j9Qj3hJN/IMG20260611185812.jpg",
    iconName: "Sparkles"
  },
  {
    id: "prod-5",
    name: "فراش أورثوبيديك ميموري إضافي",
    nameEn: "Orthopedic Memory Foam Topper",
    category: "وسائد ومستلزمات",
    categoryEn: "Pillows & Accessories",
    description: "طبقة فراش علوية (توبر) بسماكة 7 سم لتعديل صلابة مرتبتك القديمة وتجربتها بأسلوب مريح وصحي تماماً دون الحاجة لشراء سرير جديد.",
    descriptionEn: "A premium 7cm memory foam mattress topper designed to rejuvenate your existing bed with conforming luxury orthopedic support.",
    price: 90,
    features: [
      "سماكة 7 سم ميموري فوم علاجي متكامل",
      "أربطة مرنة زاوية للتثبيت في المراتب السفلية",
      "غطاء ناعم شبكي بارد قابل للغسل",
      "يسهل لفه وحفظه أو نقله"
    ],
    dimensions: "160x200 سم",
    customizable: true,
    image: "https://i.ibb.co/TxBg87Z9/IMG20260611190038.jpg",
    iconName: "Shield"
  }
];

const INITIAL_SHOWROOM_IMAGES = ALL_61_IMAGES;

const INITIAL_BOUTIQUE_IMAGES = ALL_61_IMAGES;

// Helpers to read/write database files
const readDB = (filePath: string) => {
  try {
    return JSON.parse(fs.readFileSync(filePath, "utf-8"));
  } catch (error) {
    return [];
  }
};

const writeDB = (filePath: string, data: any) => {
  fs.writeFileSync(filePath, JSON.stringify(data, null, 2));
};

// Helper to download an image from a URL and save it to a local path
const downloadImage = (imageUrl: string, localPath: string): Promise<void> => {
  return new Promise((resolve, reject) => {
    https.get(imageUrl, (response) => {
      if (response.statusCode !== 200) {
        reject(new Error(`Failed to download: Status ${response.statusCode}`));
        return;
      }
      const fileStream = fs.createWriteStream(localPath);
      response.pipe(fileStream);
      fileStream.on("finish", () => {
        fileStream.close();
        resolve();
      });
      fileStream.on("error", (err) => {
        fs.unlink(localPath, () => {});
        reject(err);
      });
    }).on("error", reject);
  });
};

// Reconstruct the original ImgBB url from cache filename
const getOriginalImgbbUrl = (filename: string): string | null => {
  if (!filename.startsWith("cache_")) return null;
  const raw = filename.substring(6); // remove "cache_"
  const underscoreIndex = raw.indexOf("_");
  if (underscoreIndex === -1) return null;
  const folder = raw.substring(0, underscoreIndex);
  const name = raw.substring(underscoreIndex + 1);
  return `https://i.ibb.co/${folder}/${name}`;
};

// Map a slow external url to a local high-speed cached url
const proxyImageUrl = (url: string): string => {
  if (url && url.startsWith("https://i.ibb.co/")) {
    const parts = url.split("/");
    const safeFilename = parts.slice(3).join("_").replace(/[^a-zA-Z0-9_\-\.]/g, "_");
    return `/uploads/cache_${safeFilename}`;
  }
  return url;
};

// Background pre-downloader for all ImgBB images to ensure maximum page performance
const preloadImages = async () => {
  console.log("Starting background image caching for maximum performance...");
  const urls: string[] = [];
  
  // Collect from products
  INITIAL_PRODUCTS.forEach(p => {
    if (p.image && p.image.startsWith("https://i.ibb.co/")) {
      urls.push(p.image);
    }
  });

  // Collect from gallery
  ALL_61_IMAGES.forEach(g => {
    if (g.image && g.image.startsWith("https://i.ibb.co/")) {
      urls.push(g.image);
    }
  });

  // Unique URLs
  const uniqueUrls = Array.from(new Set(urls));
  console.log(`Found ${uniqueUrls.length} unique ImgBB images to cache.`);

  let cachedCount = 0;
  for (const url of uniqueUrls) {
    const parts = url.split("/");
    const safeFilename = parts.slice(3).join("_").replace(/[^a-zA-Z0-9_\-\.]/g, "_");
    const filename = `cache_${safeFilename}`;
    const filePath = path.join(UPLOADS_DIR, filename);

    if (fs.existsSync(filePath)) {
      cachedCount++;
      continue;
    }

    try {
      await downloadImage(url, filePath);
      cachedCount++;
    } catch (err: any) {
      console.error(`Failed to pre-cache image: ${url}`, err.message);
    }
  }
  console.log(`Finished pre-caching. Total cached locally and fast: ${cachedCount}/${uniqueUrls.length}`);
};

// Seed databases if empty or not existing, or missing image attributes, or containing old solid-80 prices
const currentProducts = readDB(PRODUCTS_FILE);
const missingImages = currentProducts.length === 0 || currentProducts.some((p: any) => !p.image);
const hasIncorrectAll80Prices = currentProducts.some((p: any) => p.id === "prod-1" && p.price === 80);
if (!fs.existsSync(PRODUCTS_FILE) || missingImages || hasIncorrectAll80Prices) {
  fs.writeFileSync(PRODUCTS_FILE, JSON.stringify(INITIAL_PRODUCTS, null, 2));
}

// Seed or update showroom if counts differ to ensure all 61 items load
const currentShowroom = readDB(SHOWROOM_FILE);
if (!fs.existsSync(SHOWROOM_FILE) || currentShowroom.length !== INITIAL_SHOWROOM_IMAGES.length) {
  fs.writeFileSync(SHOWROOM_FILE, JSON.stringify(INITIAL_SHOWROOM_IMAGES, null, 2));
}

// Seed or update boutique if counts differ to ensure all 61 items load
const currentBoutique = readDB(BOUTIQUE_FILE);
if (!fs.existsSync(BOUTIQUE_FILE) || currentBoutique.length !== INITIAL_BOUTIQUE_IMAGES.length) {
  fs.writeFileSync(BOUTIQUE_FILE, JSON.stringify(INITIAL_BOUTIQUE_IMAGES, null, 2));
}

// Middleware
app.use(express.json({ limit: "50mb" }));
app.use(express.urlencoded({ limit: "50mb", extended: true }));

// Serve uploaded assets static path
app.use("/uploads", express.static(UPLOADS_DIR));

// Intercept requested upload files that are not on disk yet (for on-the-fly caching)
app.get("/uploads/:filename", async (req, res, next) => {
  const { filename } = req.params;
  if (!filename.startsWith("cache_")) {
    return next();
  }
  const filePath = path.join(UPLOADS_DIR, filename);

  const originalUrl = getOriginalImgbbUrl(filename);
  if (!originalUrl) {
    return next();
  }

  try {
    await downloadImage(originalUrl, filePath);
    res.sendFile(filePath);
  } catch (error) {
    console.error(`Failed to download and cache image: ${originalUrl}`, error);
    res.redirect(originalUrl);
  }
});

// APIs
// GET Products
app.get("/api/products", (req, res) => {
  const products = readDB(PRODUCTS_FILE);
  const mapped = products.map((p: any) => ({
    ...p,
    image: proxyImageUrl(p.image)
  }));
  res.json(mapped);
});

// POST Add or Update Product
app.post("/api/products", (req, res) => {
  const product = req.body;
  const products = readDB(PRODUCTS_FILE);
  const existingIndex = products.findIndex((p: any) => p.id === product.id);
  
  if (existingIndex > -1) {
    products[existingIndex] = { ...products[existingIndex], ...product };
  } else {
    products.push(product);
  }
  
  writeDB(PRODUCTS_FILE, products);
  res.json({ success: true, product });
});

// DELETE Product
app.delete("/api/products/:id", (req, res) => {
  const { id } = req.params;
  const products = readDB(PRODUCTS_FILE);
  const filtered = products.filter((p: any) => p.id !== id);
  writeDB(PRODUCTS_FILE, filtered);
  res.json({ success: true });
});

// GET Showroom Gallery
app.get("/api/showroom", (req, res) => {
  const showroom = readDB(SHOWROOM_FILE);
  const mapped = showroom.map((s: any) => ({
    ...s,
    image: proxyImageUrl(s.image)
  }));
  res.json(mapped);
});

// POST Add Showroom Image
app.post("/api/showroom", (req, res) => {
  const imageItem = req.body;
  const showroom = readDB(SHOWROOM_FILE);
  showroom.push(imageItem);
  writeDB(SHOWROOM_FILE, showroom);
  res.json({ success: true, imageItem });
});

// DELETE Showroom Image
app.delete("/api/showroom/:id", (req, res) => {
  const { id } = req.params;
  const showroom = readDB(SHOWROOM_FILE);
  const filtered = showroom.filter((s: any) => s.id !== id);
  writeDB(SHOWROOM_FILE, filtered);
  res.json({ success: true });
});

// GET Boutique Gallery
app.get("/api/boutique", (req, res) => {
  const boutique = readDB(BOUTIQUE_FILE);
  const mapped = boutique.map((b: any) => ({
    ...b,
    image: proxyImageUrl(b.image)
  }));
  res.json(mapped);
});

// POST Add Boutique Image
app.post("/api/boutique", (req, res) => {
  const imageItem = req.body;
  const boutique = readDB(BOUTIQUE_FILE);
  boutique.push(imageItem);
  writeDB(BOUTIQUE_FILE, boutique);
  res.json({ success: true, imageItem });
});

// DELETE Boutique Image
app.delete("/api/boutique/:id", (req, res) => {
  const { id } = req.params;
  const boutique = readDB(BOUTIQUE_FILE);
  const filtered = boutique.filter((b: any) => b.id !== id);
  writeDB(BOUTIQUE_FILE, filtered);
  res.json({ success: true });
});

// POST Image Upload base64 decoding to file on-disk
app.post("/api/upload", (req, res) => {
  const { image } = req.body;
  if (!image || !image.startsWith("data:")) {
    return res.status(400).json({ error: "Invalid image format" });
  }

  try {
    // Parse base64
    const matches = image.match(/^data:image\/([A-Za-z-+\/]+);base64,(.+)$/);
    if (!matches || matches.length !== 3) {
      return res.status(400).json({ error: "Invalid base64 string" });
    }

    const type = matches[1];
    const buffer = Buffer.from(matches[2], "base64");
    
    const extension = type === "jpeg" ? "jpg" : type;
    const filename = `uploaded_${Date.now()}_${Math.floor(Math.random() * 1000)}.${extension}`;
    const filePath = path.join(UPLOADS_DIR, filename);

    fs.writeFileSync(filePath, buffer);
    const url = `/uploads/${filename}`;
    
    res.json({ success: true, url });
  } catch (error: any) {
    console.error("Upload error:", error);
    res.status(500).json({ error: "Failed to upload image" });
  }
});

// RESET database state to default arrays
app.post("/api/reset", (req, res) => {
  writeDB(PRODUCTS_FILE, INITIAL_PRODUCTS);
  writeDB(SHOWROOM_FILE, INITIAL_SHOWROOM_IMAGES);
  writeDB(BOUTIQUE_FILE, INITIAL_BOUTIQUE_IMAGES);
  res.json({ success: true });
});

// Vite middleware flow for full SPA integration in dev/prod modes
async function startServer() {
  if (process.env.NODE_ENV !== "production") {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: "spa",
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.join(process.cwd(), "dist");
    app.use(express.static(distPath));
    app.get("*", (req, res) => {
      res.sendFile(path.join(distPath, "index.html"));
    });
  }

  app.listen(PORT, "0.0.0.0", () => {
    console.log(`Server running on http://localhost:${PORT}`);
    preloadImages().catch(err => console.error("Error trigger in preloading images:", err));
  });
}

startServer();
