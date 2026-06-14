import React, { useState, useEffect } from "react";
import { 
  Monitor, 
  Smartphone, 
  Copy, 
  Download, 
  Sparkles, 
  Plus, 
  Trash2, 
  Code, 
  Image as ImageIcon, 
  Check, 
  Zap, 
  Settings, 
  LayoutGrid, 
  RefreshCw, 
  HelpCircle, 
  ExternalLink,
  Layers,
  ArrowRight
} from "lucide-react";
import { motion, AnimatePresence } from "motion/react";

interface ImgBBImage {
  id: string;
  url: string;
  title: string;
  category?: string;
  desc?: string;
}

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

interface ImgbbGeneratorProps {
  lang: "ar" | "en";
}

export default function ImgbbGenerator({ lang }: ImgbbGeneratorProps) {
  // Local storage persistence for user added images
  const [images, setImages] = useState<ImgBBImage[]>(() => {
    const saved = localStorage.getItem("imgbb_generator_images");
    if (saved) {
      try {
        return JSON.parse(saved);
      } catch (e) {
        // ignore
      }
    }
    return [
      {
        id: "img-1",
        url: "https://images.unsplash.com/photo-1540518614846-7eded433c457?auto=format&fit=crop&w=800&q=80",
        title: lang === "ar" ? "صالون مغربي فاخر بالأحباس" : "Luxury Moroccan Salon at Al-Habous",
        category: lang === "ar" ? "صالون" : "Salon",
        desc: lang === "ar" ? "ألوان متناسقة وتطريز دقيق يناسب الفيلات والشقق الراقية." : "Elegant matching patterns handcrafted from premium velvet fabrics."
      },
      {
        id: "img-2",
        url: "https://images.unsplash.com/photo-1505693416388-ac5ce068fe85?auto=format&fit=crop&w=800&q=80",
        title: lang === "ar" ? "مرتبة طبية لحماية العمود الفقري" : "Therapeutic Spine Support Mattress",
        category: lang === "ar" ? "مرتبة" : "Mattress",
        desc: lang === "ar" ? "دعم كامل وموزع بانتظام لنقاط الضغط من أجل تجربة نوم مريحة وعميقة." : "Even pressure point allocation with medical foam elements and high ventilation."
      },
      {
        id: "img-3",
        url: "https://images.unsplash.com/photo-1616594039964-ae9021a400a0?auto=format&fit=crop&w=800&q=80",
        title: lang === "ar" ? "وسائد ريش مغربية مطرزة" : "Handcrafted Moroccan Embroidery Pillow",
        category: lang === "ar" ? "وسادة" : "Pillows",
        desc: lang === "ar" ? "نقوش مذهبة عتيقة تضفي لمسة ملكية فريدة على أثاث الغرفة." : "Intricate gold lace details stitched by local Marrakesh artisans."
      }
    ];
  });

  // Controls state
  const [layoutStyle, setLayoutStyle] = useState<"grid" | "masonry" | "slider" | "hero">("grid");
  const [columns, setColumns] = useState<number>(3);
  const [gapSize, setGapSize] = useState<"none" | "small" | "medium" | "large">("medium");
  const [hoverEffect, setHoverEffect] = useState<"zoom" | "lift" | "fade" | "scale" | "none">("zoom");
  const [shadowSize, setShadowSize] = useState<"none" | "sm" | "md" | "lg" | "xl">("md");
  const [aspectRatio, setAspectRatio] = useState<"square" | "video" | "classic" | "tall" | "auto">("video");
  const [isLazyEnabled, setIsLazyEnabled] = useState<boolean>(true);
  const [simulateDevice, setSimulateDevice] = useState<"desktop" | "mobile">("desktop");
  const [codeType, setCodeType] = useState<"html-css" | "tailwind">("html-css");
  
  // Form state
  const [inputUrl, setInputUrl] = useState("");
  const [inputTitle, setInputTitle] = useState("");
  const [inputCategory, setInputCategory] = useState("");
  const [inputDesc, setInputDesc] = useState("");

  const [copySuccess, setCopySuccess] = useState(false);
  const [showInstructions, setShowInstructions] = useState(true);

  // Sync images state with local storage
  useEffect(() => {
    localStorage.setItem("imgbb_generator_images", JSON.stringify(images));
  }, [images]);

  const handleUrlInputChange = (val: string) => {
    const { url, title } = parseImgBBLink(val);
    setInputUrl(url);
    if (title) {
      setInputTitle(title);
    }
  };

  const handleAddImage = (e: React.FormEvent) => {
    e.preventDefault();
    if (!inputUrl.trim()) return;

    // Validate that URL looks like an image link or standard online URL
    const cleanUrl = inputUrl.trim();
    const newImg: ImgBBImage = {
      id: "img-" + Date.now(),
      url: cleanUrl,
      title: inputTitle.trim() || (lang === "ar" ? `صورة معرض رقم ${images.length + 1}` : `Gallery Image #${images.length + 1}`),
      category: inputCategory.trim() || (lang === "ar" ? "معروضات" : "Showroom"),
      desc: inputDesc.trim() || ""
    };

    setImages([...images, newImg]);
    setInputUrl("");
    setInputTitle("");
    setInputCategory("");
    setInputDesc("");
  };

  const handleDeleteImage = (id: string) => {
    setImages(images.filter(img => img.id !== id));
  };

  const handleResetDefaults = () => {
    if (window.confirm(lang === "ar" ? "هل أنت متأكد من إعادة ضبط الصور إلى العينات الافتراضية؟" : "Are you sure you want to reset to default sample images?")) {
      localStorage.removeItem("imgbb_generator_images");
      window.location.reload();
    }
  };

  // CSS mappings
  const getGapClass = () => {
    switch (gapSize) {
      case "none": return "gap-0";
      case "small": return "gap-2 sm:gap-3";
      case "medium": return "gap-4 sm:gap-6";
      case "large": return "gap-6 sm:gap-10";
    }
  };

  const getColsClass = (colsNum: number) => {
    switch (colsNum) {
      case 1: return "grid-cols-1";
      case 2: return "grid-cols-1 sm:grid-cols-2";
      case 3: return "grid-cols-1 sm:grid-cols-2 lg:grid-cols-3";
      case 4: return "grid-cols-1 sm:grid-cols-2 lg:grid-cols-4";
      case 5: return "grid-cols-2 sm:grid-cols-3 lg:grid-cols-5";
      case 6: return "grid-cols-2 sm:grid-cols-3 lg:grid-cols-6";
      default: return "grid-cols-1 sm:grid-cols-2 lg:grid-cols-3";
    }
  };

  const getAspectClass = () => {
    switch (aspectRatio) {
      case "square": return "aspect-square";
      case "video": return "aspect-video";
      case "classic": return "aspect-[4/3]";
      case "tall": return "aspect-[3/4]";
      case "auto": return "aspect-auto";
    }
  };

  const getShadowClass = () => {
    switch (shadowSize) {
      case "none": return "shadow-none";
      case "sm": return "shadow-sm";
      case "md": return "shadow-md";
      case "lg": return "shadow-lg";
      case "xl": return "shadow-xl";
    }
  };

  // Raw code generator
  const generateCodeString = () => {
    if (codeType === "tailwind") {
      // Tailwind CSS output
      let galleryClass = "";
      if (layoutStyle === "grid") {
        galleryClass = `grid grid-cols-1 ${columns > 1 ? `sm:grid-cols-${Math.min(2, columns)} lg:grid-cols-${columns}` : ""} ${getGapClass()} w-full`;
      } else if (layoutStyle === "masonry") {
        galleryClass = `columns-1 sm:columns-2 lg:columns-${Math.min(4, columns)} ${getGapClass() === "gap-0" ? "gap-0" : getGapClass() === "gap-2 sm:gap-3" ? "gap-3" : getGapClass() === "gap-4 sm:gap-6" ? "gap-6" : "gap-10"} w-full`;
      } else if (layoutStyle === "slider") {
        galleryClass = `flex overflow-y-hidden overflow-x-auto snap-x snap-mandatory ${getGapClass()} py-4 w-full scroll-smooth`;
      } else {
        // Hero list layout
        galleryClass = `flex flex-col gap-12 w-full`;
      }

      const itemsStr = images.map((img) => {
        let itemClass = `relative overflow-hidden group rounded-2xl ${getShadowClass()} bg-neutral-900 border border-neutral-800 transition-all duration-300`;
        if (hoverEffect === "lift") itemClass += " hover:-translate-y-2 hover:shadow-2xl hover:border-amber-500/20";
        if (hoverEffect === "scale") itemClass += " hover:scale-[1.02]";
        
        let imgClass = "w-full object-cover transition-all duration-700 ease-out";
        if (hoverEffect === "zoom") imgClass += " group-hover:scale-110";
        if (hoverEffect === "fade") imgClass += " opacity-95 group-hover:opacity-100";

        const lazyAttr = isLazyEnabled ? ' loading="lazy"' : "";
        const aspectVal = layoutStyle === "masonry" ? "mb-4 inline-block w-full" : getAspectClass();

        return `  <!-- Card Item -->
  <div class="${itemClass} ${layoutStyle === "masonry" ? aspectVal : ""}">
    <div class="${layoutStyle === "masonry" ? "" : aspectVal} overflow-hidden bg-neutral-800">
      <img 
        src="${img.url}" 
        alt="${img.title}"${lazyAttr}
        class="w-full ${layoutStyle === "masonry" ? "h-auto" : "h-full"} ${imgClass}"
      />
    </div>
    <!-- Overlay details style -->
    <div class="absolute bottom-0 inset-x-0 bg-gradient-to-t from-black/90 via-black/55 to-transparent p-5 text-left transform translate-y-2 group-hover:translate-y-0 transition-all duration-300 flex flex-col justify-end">
      <span class="text-[10px] font-bold text-amber-400 tracking-wider uppercase mb-1">${img.category || "Showroom"}</span>
      <h3 class="text-sm font-bold text-white tracking-tight">${img.title}</h3>
      ${img.desc ? `<p class="text-[11px] text-neutral-300 mt-1 line-clamp-2 font-normal">${img.desc}</p>` : ""}
    </div>
  </div>`;
      }).join("\n\n");

      return `<!-- Responsive Direct ImgBB Gallery (Tailwind CSS Version) -->
<div class="w-full max-w-7xl mx-auto px-4 py-12">
  <div class="text-center mb-10">
    <span class="text-xs font-bold text-amber-500 tracking-widest uppercase">✨ ${lang === "ar" ? "معرض أفرشة أسكاون" : "Askaoun Gallery showcase"}</span>
    <h2 class="text-2xl sm:text-4xl font-extrabold mt-2 text-white">${lang === "ar" ? "المعرض التفاعلي الفاخر" : "Premium Interactive Showroom"}</h2>
  </div>

  <div class="${galleryClass}">
${itemsStr}
  </div>
</div>`;
    } else {
      // HTML + Raw CSS grid with media query and custom variables
      const itemsHtml = images.map((img) => {
        const lazyAttr = isLazyEnabled ? ' loading="lazy"' : "";
        
        let cardExtra = "";
        if (hoverEffect === "lift") cardExtra = " card-lift";
        if (hoverEffect === "scale") cardExtra = " card-scale";

        let imgExtra = "";
        if (hoverEffect === "zoom") imgExtra = " img-zoom";
        if (hoverEffect === "fade") imgExtra = " img-fade";

        return `    <!-- معرض أسكاون - كرت رقم ${img.id} -->
    <div class="gallery-card${cardExtra}">
      <div class="image-wrapper">
        <img 
          src="${img.url}" 
          alt="${img.title}"${lazyAttr}
          class="gallery-img${imgExtra}"
        />
      </div>
      <div class="card-overlay">
        <span class="card-category">${img.category || "Boutique"}</span>
        <h3 class="card-title">${img.title}</h3>
        ${img.desc ? `<p class="card-desc">${img.desc}</p>` : ""}
      </div>
    </div>`;
      }).join("\n\n");

      // Set styles based on properties
      const gapPx = gapSize === "none" ? "0px" : gapSize === "small" ? "12px" : gapSize === "medium" ? "24px" : "40px";
      const aspectVal = aspectRatio === "square" ? "1 / 1" : aspectRatio === "video" ? "16 / 9" : aspectRatio === "classic" ? "4 / 3" : aspectRatio === "tall" ? "3 / 4" : "auto";
      
      let flexStyles = "";
      if (layoutStyle === "grid") {
        flexStyles = `  display: grid;
  grid-template-columns: repeat(1, minmax(0, 1fr));
  gap: ${gapPx};
  width: 100%;`;
      } else if (layoutStyle === "masonry") {
        flexStyles = `  column-count: 1;
  column-gap: ${gapPx};
  width: 100%;`;
      } else if (layoutStyle === "slider") {
        flexStyles = `  display: flex;
  overflow-x: auto;
  scroll-snap-type: x mandatory;
  gap: ${gapPx};
  padding-bottom: 12px;
  width: 100%;
  scrollbar-width: thin;`;
      } else {
        flexStyles = `  display: flex;
  flex-direction: column;
  gap: 32px;
  width: 100%;`;
      }

      return `<!DOCTYPE html>
<html lang="${lang}">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>${lang === "ar" ? "معرض الصور المتجاوب والسهل" : "Responsive ImgBB Image Gallery"}</title>
  
  <style>
    /* الإعدادات الأساسية وألوان السمة الملكية المغربية للخط */
    :root {
      --primary-color: #d97706; /* لون عسلي ذهبي فخم */
      --bg-dark: #12100e;       /* خلفية داكنة تناسب الفخامة */
      --card-bg: #1e1a17;       /* بطاقات دكنة دافئة */
      --text-main: #f5f5f5;
      --text-muted: #a3a3a3;
      --shadow-sm: 0 1px 3px rgba(0,0,0,0.4);
      --shadow-md: 0 4px 6px -1px rgba(0,0,0,0.5), 0 2px 4px -1px rgba(0,0,0,0.5);
      --shadow-lg: 0 10px 15px -3px rgba(0,0,0,0.6), 0 4px 6px -2px rgba(0,0,0,0.6);
      --shadow-xl: 0 20px 25px -5px rgba(0,0,0,0.7), 0 10px 10px -5px rgba(0,0,0,0.7);
    }

    body {
      background-color: var(--bg-dark);
      color: var(--text-main);
      font-family: system-ui, -apple-system, sans-serif;
      margin: 0;
      padding: 0;
      direction: ${lang === "ar" ? "rtl" : "ltr"};
    }

    .gallery-container {
      max-w: 1200px;
      margin: 0 auto;
      padding: 48px 24px;
    }

    .gallery-header {
      text-align: center;
      margin-bottom: 48px;
    }

    .gallery-header .badge {
      color: var(--primary-color);
      font-size: 11px;
      font-weight: 700;
      letter-spacing: 2px;
      text-transform: uppercase;
      padding: 6px 14px;
      background: rgba(217, 119, 6, 0.1);
      border: 1px solid rgba(217, 119, 6, 0.25);
      border-radius: 99px;
      display: inline-block;
    }

    .gallery-header h2 {
      font-size: 32px;
      margin-top: 12px;
      font-weight: 900;
      color: #fff;
    }

    /* تخطيط مرن ومتجاوب متوافق مع الكمبيوتر والموبايل */
    .gallery-layout {
${flexStyles}
    }

    /* تنسيق الكرت الفاخر */
    .gallery-card {
      position: relative;
      background-color: var(--card-bg);
      border: 1px solid #2d2621;
      border-radius: 18px;
      overflow: hidden;
      box-shadow: ${shadowSize === "none" ? "none" : `var(--shadow-${shadowSize})`};
      transition: all 0.35s cubic-bezier(0.16, 1, 0.3, 1);
      ${layoutStyle === "masonry" ? "margin-bottom: 16px; display: inline-block; width: 100%;" : ""}
      ${layoutStyle === "slider" ? "flex: 0 0 280px; scroll-snap-align: start;" : ""}
    }

    .image-wrapper {
      position: relative;
      width: 100%;
      aspect-ratio: ${aspectRatio === "auto" ? "auto" : aspectVal};
      overflow: hidden;
      background-color: #2c2520;
    }

    .gallery-img {
      width: 100%;
      height: 100%;
      object-fit: cover;
      transition: all 0.65s cubic-bezier(0.16, 1, 0.3, 1);
    }

    /* تأثيرات التمرير بالماوس */
    .img-zoom:hover {
      transform: scale(1.08);
    }

    .img-fade {
      opacity: 0.9;
    }
    .img-fade:hover {
      opacity: 1;
    }

    .card-lift:hover {
      transform: translateY(-8px);
      border-color: rgba(217, 119, 6, 0.35);
      box-shadow: var(--shadow-xl);
    }

    .card-scale:hover {
      transform: scale(1.02);
    }

    /* التراكب الأنيق للتفاصيل */
    .card-overlay {
      position: absolute;
      bottom: 0;
      left: 0;
      right: 0;
      background: linear-gradient(to top, rgba(0,0,0,0.95) 0%, rgba(0,0,0,0.5) 60%, transparent 100%);
      padding: 24px;
      transform: translateY(12px);
      transition: all 0.3s ease;
      display: flex;
      flex-direction: column;
      justify-content: flex-end;
      text-align: ${lang === "ar" ? "right" : "left"};
    }

    .gallery-card:hover .card-overlay {
      transform: translateY(0);
    }

    .card-category {
      font-size: 10px;
      color: var(--primary-color);
      font-weight: 700;
      letter-spacing: 1.5px;
      text-transform: uppercase;
      margin-bottom: 6px;
    }

    .card-title {
      font-size: 15px;
      font-weight: 700;
      color: #fff;
      margin: 0;
    }

    .card-desc {
      font-size: 11px;
      color: var(--text-muted);
      margin-top: 6px;
      margin-bottom: 0;
      line-height: 1.5;
      display: -webkit-box;
      -webkit-line-clamp: 2;
      -webkit-box-orient: vertical;
      overflow: hidden;
    }

    /* التجاوب مع شاشات الكمبيوتر والتابلت */
    @media (min-width: 640px) {
      .gallery-layout {
        ${layoutStyle === "grid" ? `grid-template-columns: repeat(${Math.min(2, columns)}, minmax(0, 1fr));` : ""}
        ${layoutStyle === "masonry" ? "column-count: 2;" : ""}
      }
    }

    @media (min-width: 1024px) {
      .gallery-layout {
        ${layoutStyle === "grid" ? `grid-template-columns: repeat(${columns}, minmax(0, 1fr));` : ""}
        ${layoutStyle === "masonry" ? `column-count: ${Math.min(4, columns)};` : ""}
        ${layoutStyle === "slider" ? "flex-wrap: nowrap;" : ""}
      }
      .gallery-card {
        ${layoutStyle === "slider" ? "flex: 0 0 calc((100% - 24px * 2) / 3);" : ""}
      }
    }
  </style>
</head>
<body>

  <div class="gallery-container">
    <div class="gallery-header">
      <span class="badge">✨ ${lang === "ar" ? "أفرشة أسكاون بمراكش" : "Luxury Bedding Showcase"}</span>
      <h2>${lang === "ar" ? "معرض الصور المتجاوب" : "Dynamic Image Showroom"}</h2>
    </div>

    <!-- شبكة المعرض الأساسية -->
    <div class="gallery-layout">
${itemsHtml}
    </div>
  </div>

</body>
</html>`;
    }
  };

  const handleCopyToClipboard = () => {
    const code = generateCodeString();
    navigator.clipboard.writeText(code);
    setCopySuccess(true);
    setTimeout(() => setCopySuccess(false), 2000);
  };

  const handleDownloadFile = () => {
    const code = generateCodeString();
    const blob = new Blob([code], { type: "text/html;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = "gallery.html";
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  return (
    <div className="w-full text-start text-neutral-800" id="imgbb-helper-main">
      
      {/* Informational Header */}
      <div className="bg-amber-950 text-amber-50 rounded-3xl p-6 sm:p-10 mb-8 shadow-md relative overflow-hidden" id="imgbb-co-banner">
        <div className="absolute right-0 top-0 w-96 h-96 bg-amber-500/10 rounded-full blur-3xl pointer-events-none"></div>
        <div className="relative z-10 max-w-4xl">
          <div className="inline-flex items-center gap-1.5 px-3 py-1 bg-amber-800/60 rounded-full text-amber-300 text-xs font-bold border border-amber-700 mb-4 animate-pulse">
            <Zap className="w-3.5 h-3.5" />
            <span>{lang === "ar" ? "مساعد الكود لروابط الصور المباشرة" : "ImgBB Dynamic Code Builder"}</span>
          </div>
          
          <h2 className="text-2xl sm:text-4xl font-extrabold tracking-tight mb-3">
            {lang === "ar" ? "تضمين صور وموقع سريع متجاوب 🚀" : "Embed ImgBB Directly with Zero Speed Loss 🚀"}
          </h2>
          
          <p className="text-sm text-amber-200/90 leading-relaxed max-w-3xl mb-4">
            {lang === "ar" 
              ? "أدخل روابط صورك المباشرة (التي قمت برفعها على ImgBB)، واختر التنسيق ونوع التأثير المناسب لصالوناتك وأفرشتك. سيقوم المساعد ببناء الكود المتجاوب (Responsive) وحقن تقنية تحميل الكسل (Lazy Loading) تلقائياً لتحقيق سرعة فتح قصوى لزوارك على الهاتف والحاسوب."
              : "Paste your direct ImgBB links and construct a gorgeous, responsive, lazy-loaded gallery. Live customize breakpoints, columns, effects, and shadows then fetch ready-to-use HTML/CSS in seconds."}
          </p>

          <button 
            onClick={() => setShowInstructions(!showInstructions)}
            className="text-xs text-amber-400 hover:text-white font-bold inline-flex items-center gap-1.5 transition-colors underline"
          >
            <HelpCircle className="w-4 h-4" />
            <span>{lang === "ar" ? "كيف تحصل على روابط ImgBB المباشرة؟" : "How to grab direct ImgBB links?"}</span>
          </button>
        </div>
      </div>

      {/* Guide Card (ImgBB documentation guide on fetching exact links ending in .jpg) */}
      <AnimatePresence>
        {showInstructions && (
          <motion.div 
            initial={{ opacity: 0, y: -20 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -20 }}
            className="bg-neutral-900 border border-neutral-800 text-neutral-300 rounded-3.5xl p-6 sm:p-8 mb-8 space-y-4 shadow-inner"
            id="imgbb-instructions-panel"
          >
            <div className="flex items-center justify-between">
              <span className="text-sm font-black text-amber-400 flex items-center gap-2">
                <Sparkles className="w-4 h-4" />
                <span>{lang === "ar" ? "خطوات استخراج روابط ImgBB المباشرة الصالحة" : "How to get Direct links from ImgBB"}</span>
              </span>
              <button 
                onClick={() => setShowInstructions(false)}
                className="text-xs hover:text-white text-neutral-500 bg-neutral-800/80 hover:bg-neutral-800 px-3 py-1.5 rounded-xl transition"
              >
                {lang === "ar" ? "إخفاء التعليمات" : "Dismiss Information"}
              </button>
            </div>
            
            <div className="grid grid-cols-1 md:grid-cols-3 gap-6 text-xs text-start">
              <div className="bg-neutral-950 p-4 rounded-2xl border border-neutral-800/80 space-y-1.5">
                <div className="w-6 h-6 flex items-center justify-center bg-amber-500 text-neutral-900 font-extrabold rounded-full mb-2">1</div>
                <h4 className="font-bold text-white">{lang === "ar" ? "ارفع صورك" : "Upload Your Images"}</h4>
                <p className="text-neutral-400 leading-normal">
                  {lang === "ar" 
                    ? "اذهب إلى الموقع المجاني ImgBB وارفع الصورة التي تريد تضمينها (مثلا صورة صالون مغربي أو مرتبة)."
                    : "Go to ImgBB and upload your bedding or salon designs safely."}
                </p>
              </div>

              <div className="bg-neutral-950 p-4 rounded-2xl border border-neutral-800/80 space-y-1.5">
                <div className="w-6 h-6 flex items-center justify-center bg-amber-500 text-neutral-900 font-extrabold rounded-full mb-2">2</div>
                <h4 className="font-bold text-white">{lang === "ar" ? "تعديل خيار التضمين" : "Change Embed Codes option"}</h4>
                <p className="text-neutral-400 leading-normal">
                  {lang === "ar" 
                    ? "بعد اكتمال الرفع الشاشي، غير قائمة الاختيار المنسدل من 'روابط المتابعة' (Viewer links) إلى 'الروابط المباشرة' (Direct Links)."
                    : "After uploading, change the dropdown menu from 'Viewer Links' to 'Direct Links'."}
                </p>
              </div>

              <div className="bg-neutral-950 p-4 rounded-2xl border border-neutral-800/80 space-y-1.5">
                <div className="w-6 h-6 flex items-center justify-center bg-amber-500 text-neutral-900 font-extrabold rounded-full mb-2">3</div>
                <h4 className="font-bold text-white">{lang === "ar" ? "الروابط المباشرة تنتهي بملحق" : "Must contain extension"}</h4>
                <p className="text-neutral-400 leading-normal">
                  {lang === "ar" 
                    ? "تأكد من أن الرابط الذي نسخته ينتهي بصيغة الصورة مباشرة مثل jpg. أو png. أو webp. (مثال: https://i.ibb.co/6ndSm06/sala1.jpg)"
                    : "The URL must look like: https://i.ibb.co/6ndSm06/sala1.jpg and have an image extension."}
                </p>
              </div>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
        
        {/* Left Side: Generator Control Panel */}
        <div className="lg:col-span-4 space-y-6">
          
          {/* Form to Add Images */}
          <div className="bg-white border border-neutral-200 rounded-3xl p-5 shadow-xs">
            <h3 className="text-sm font-black text-neutral-900 flex items-center gap-2 mb-4">
              <Plus className="w-4 h-4 text-amber-500" />
              <span>{lang === "ar" ? "إضافة رابط مباشر من ImgBB" : "Add Direct Image URL"}</span>
            </h3>
            
            <form onSubmit={handleAddImage} className="space-y-4">
              <div>
                <label className="block text-xs font-bold text-neutral-500 mb-1">
                  {lang === "ar" ? "رابط الصورة المباشر من ImgBB *" : "Direct Image URL *"}
                </label>
                <input 
                  type="url" 
                  className="w-full bg-neutral-50 border border-neutral-200 text-xs rounded-xl px-3.5 py-2.5 text-neutral-900 placeholder-neutral-400 focus:outline-amber-500 focus:border-amber-500 transition"
                  placeholder="https://i.ibb.co/.../image.jpg"
                  value={inputUrl}
                  onChange={(e) => handleUrlInputChange(e.target.value)}
                  required
                />
                {inputUrl && (() => {
                  const check = checkImgBBLinkValidity(inputUrl);
                  if (!check.isValid) {
                    return (
                      <p className="mt-1.5 text-xs text-red-600 font-bold bg-red-50 border border-red-100 p-2 rounded-lg flex items-start gap-1.5 leading-snug text-start">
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

              <div>
                <label className="block text-xs font-bold text-neutral-500 mb-1">
                  {lang === "ar" ? "العنوان أو الوصف القصير" : "Image Caption / Title"}
                </label>
                <input 
                  type="text" 
                  className="w-full bg-neutral-50 border border-neutral-200 text-xs rounded-xl px-3.5 py-2.5 text-neutral-900 placeholder-neutral-400 focus:outline-amber-500 focus:border-amber-500 transition"
                  placeholder={lang === "ar" ? "مثال: صالون مغربي ذهبي" : "e.g., Elegant Damascus Bedspread"}
                  value={inputTitle}
                  onChange={(e) => setInputTitle(e.target.value)}
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold text-neutral-500 mb-1">
                    {lang === "ar" ? "التصنيف" : "Category"}
                  </label>
                  <input 
                    type="text" 
                    className="w-full bg-neutral-50 border border-neutral-200 text-xs rounded-xl px-3.5 py-2.5 text-neutral-900 placeholder-neutral-400 focus:outline-amber-500 focus:border-amber-500 transition"
                    placeholder={lang === "ar" ? "صالون، مرتبة" : "Salon, Mattress"}
                    value={inputCategory}
                    onChange={(e) => setInputCategory(e.target.value)}
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-neutral-500 mb-1">
                    {lang === "ar" ? "وصف فرعي" : "Sub-caption"}
                  </label>
                  <input 
                    type="text" 
                    className="w-full bg-neutral-50 border border-neutral-200 text-xs rounded-xl px-3.5 py-2.5 text-neutral-900 placeholder-neutral-400 focus:outline-amber-500 focus:border-amber-500 transition"
                    placeholder="..."
                    value={inputDesc}
                    onChange={(e) => setInputDesc(e.target.value)}
                  />
                </div>
              </div>

              <button 
                type="submit"
                className="w-full bg-amber-500 hover:bg-amber-600 font-bold text-white text-xs py-3 rounded-xl transition shadow hover:shadow-lg hover:shadow-amber-500/15 cursor-pointer flex items-center justify-center gap-1.5"
              >
                <Plus className="w-4 h-4" />
                <span>{lang === "ar" ? "إدراج الصورة في المعرض المباشر" : "Add Image To Custom Grid"}</span>
              </button>
            </form>
          </div>

          {/* Quick Layout & Style Controls */}
          <div className="bg-white border border-neutral-200 rounded-3xl p-5 shadow-xs space-y-5">
            <h3 className="text-sm font-black text-neutral-900 flex items-center gap-2">
              <Settings className="w-4 h-4 text-amber-500" />
              <span>{lang === "ar" ? "لوحة التخصيص والخيارات" : "Responsive Customizer Layout"}</span>
            </h3>

            {/* Layout Style Grid */}
            <div className="space-y-2 text-xs">
              <span className="font-bold text-neutral-600 block">{lang === "ar" ? "قالب التخطيط" : "Structure style"}</span>
              <div className="grid grid-cols-2 gap-2">
                {[
                  { id: "grid", labelAr: "شبكة متطابقة (Grid)", labelEn: "Equal Grid" },
                  { id: "masonry", labelAr: "غير منتظم (Masonry)", labelEn: "Flow Masonry" },
                  { id: "slider", labelAr: "شريط منزلق (Slider)", labelEn: "Carousel" },
                  { id: "hero", labelAr: "بانر طولي (List)", labelEn: "Hero Rows" }
                ].map((lyStyle) => (
                  <button 
                    key={lyStyle.id}
                    onClick={() => setLayoutStyle(lyStyle.id as any)}
                    className={`p-2.5 rounded-xl border text-center transition font-semibold cursor-pointer ${layoutStyle === lyStyle.id ? "bg-amber-50 border-amber-500 text-amber-800" : "bg-neutral-50/50 border-neutral-200 text-neutral-600 hover:bg-neutral-50"}`}
                  >
                    {lang === "ar" ? lyStyle.labelAr : lyStyle.labelEn}
                  </button>
                ))}
              </div>
            </div>

            {/* Layout Columns Input */}
            {layoutStyle !== "hero" && (
              <div className="space-y-1.5 text-xs">
                <div className="flex justify-between items-center">
                  <span className="font-semibold text-neutral-600">{lang === "ar" ? "الأعمدة في الحاسوب" : "PC Columns count"}</span>
                  <span className="font-bold text-amber-600">{columns}</span>
                </div>
                <input 
                  type="range" 
                  min="1" 
                  max="6" 
                  value={columns}
                  onChange={(e) => setColumns(Number(e.target.value))}
                  className="w-full h-1.5 bg-neutral-100 rounded-lg appearance-none cursor-pointer accent-amber-500"
                />
              </div>
            )}

            {/* Spacing / Gap Picker */}
            <div className="space-y-1.5 text-xs">
              <span className="font-bold text-neutral-600 block">{lang === "ar" ? "المسافة الفاصلة" : "Card Inner Gaps"}</span>
              <div className="grid grid-cols-4 gap-1.5">
                {[
                  { id: "none", labelAr: "بدون", labelEn: "None" },
                  { id: "small", labelAr: "صغير", labelEn: "Small" },
                  { id: "medium", labelAr: "وسط", labelEn: "Med" },
                  { id: "large", labelAr: "واسع", labelEn: "Wide" }
                ].map((gp) => (
                  <button 
                    key={gp.id}
                    onClick={() => setGapSize(gp.id as any)}
                    className={`py-1.5 rounded-lg border text-center transition text-[10px] sm:text-[11px] font-bold cursor-pointer ${gapSize === gp.id ? "bg-amber-50 border-amber-500 text-amber-800" : "bg-neutral-50/50 border-neutral-200 text-neutral-600 hover:bg-neutral-50"}`}
                  >
                    {lang === "ar" ? gp.labelAr : gp.labelEn}
                  </button>
                ))}
              </div>
            </div>

            {/* Aspect Ratio Picker */}
            {layoutStyle !== "masonry" && (
              <div className="space-y-1.5 text-xs">
                <span className="font-bold text-neutral-600 block">{lang === "ar" ? "نسبة أبعاد الصورة" : "Image Aspect Fit"}</span>
                <div className="grid grid-cols-3 gap-1.5">
                  {[
                    { id: "video", labelAr: "سينمائي 16:9", labelEn: "16:9 Landscape" },
                    { id: "square", labelAr: "مربع 1:1", labelEn: "1:1 Square" },
                    { id: "classic", labelAr: "كلاسيك 4:3", labelEn: "4:3 TV" },
                    { id: "tall", labelAr: "طولي 3:4", labelEn: "3:4 Portrait" },
                    { id: "auto", labelAr: "طبيعي", labelEn: "Original auto" }
                  ].map((asp) => (
                    <button 
                      key={asp.id}
                      onClick={() => setAspectRatio(asp.id as any)}
                      className={`py-1.5 rounded-lg border text-center transition text-[10px] font-bold cursor-pointer ${aspectRatio === asp.id ? "bg-amber-50 border-amber-500 text-amber-800" : "bg-neutral-50/50 border-neutral-200 text-neutral-600 hover:bg-neutral-50"}`}
                    >
                      {lang === "ar" ? asp.labelAr : asp.labelEn}
                    </button>
                  ))}
                </div>
              </div>
            )}

            {/* Hover Animations */}
            <div className="space-y-1.5 text-xs">
              <span className="font-bold text-neutral-600 block">{lang === "ar" ? "التفاعل عند حركة الماوس" : "Hover Animations & Feedback"}</span>
              <div className="grid grid-cols-2 gap-1.5">
                {[
                  { id: "zoom", labelAr: "تقريب داخلي 🔍", labelEn: "Inside Zoom 🔍" },
                  { id: "lift", labelAr: "ارتفاع بسيط ⬆️", labelEn: "Gentle Lift ⬆️" },
                  { id: "scale", labelAr: "تكبير الكرت كامل", labelEn: "Card Scale" },
                  { id: "fade", labelAr: "بريق الألوان ✨", labelEn: "Color fade ✨" },
                  { id: "none", labelAr: "لا شيء", labelEn: "None" }
                ].map((hv) => (
                  <button 
                    key={hv.id}
                    onClick={() => setHoverEffect(hv.id as any)}
                    className={`py-1.5 rounded-lg border text-center transition text-[10px] font-bold cursor-pointer ${hoverEffect === hv.id ? "bg-amber-50 border-amber-500 text-amber-800" : "bg-neutral-50/50 border-neutral-200 text-neutral-600 hover:bg-neutral-50"}`}
                  >
                    {lang === "ar" ? hv.labelAr : hv.labelEn}
                  </button>
                ))}
              </div>
            </div>

            {/* Shadow Selectors */}
            <div className="space-y-1.5 text-xs">
              <span className="font-bold text-neutral-600 block">{lang === "ar" ? "عمق الظل (Shadow)" : "Elevation Shadow Depth"}</span>
              <div className="grid grid-cols-5 gap-1">
                {[
                  { id: "none", val: "بدون" },
                  { id: "sm", val: "خفيف" },
                  { id: "md", val: "وسط" },
                  { id: "lg", val: "قوي" },
                  { id: "xl", val: "عميق" }
                ].map((sd) => (
                  <button 
                    key={sd.id}
                    onClick={() => setShadowSize(sd.id as any)}
                    className={`py-1 rounded-lg border text-center transition text-[10px] font-bold cursor-pointer ${shadowSize === sd.id ? "bg-amber-50 border-amber-500 text-amber-800" : "bg-neutral-50/50 border-neutral-200 text-neutral-600 hover:bg-neutral-50"}`}
                  >
                    {sd.val}
                  </button>
                ))}
              </div>
            </div>

            {/* Lazy Load Switch */}
            <div className="flex items-center justify-between p-2.5 bg-green-50 border border-green-200 text-green-900 rounded-2xl text-xs">
              <div className="space-y-0.5">
                <span className="font-black flex items-center gap-1">
                  <Zap className="w-3.5 h-3.5 text-green-600" />
                  <span>تفعيل الـ Lazy Loading</span>
                </span>
                <p className="text-[10px] text-green-800">{lang === "ar" ? "تسريع هائل وتحميل فوري للصور" : "Increases loading speed exponentially"}</p>
              </div>
              <button 
                onClick={() => setIsLazyEnabled(!isLazyEnabled)}
                className={`w-10 h-6 flex items-center rounded-full p-0.5 duration-300 transition-colors focus:outline-none cursor-pointer ${isLazyEnabled ? "bg-green-600" : "bg-neutral-300"}`}
              >
                <div className={`bg-white w-5 h-5 rounded-full shadow transform duration-300 ${isLazyEnabled ? (lang === "ar" ? "-translate-x-4" : "translate-x-4") : "translate-x-0"}`}></div>
              </button>
            </div>

            {/* Reset Button */}
            <button 
              onClick={handleResetDefaults}
              className="w-full text-center text-[10px] font-bold text-neutral-400 hover:text-red-500 transition-colors py-1 flex items-center justify-center gap-1"
            >
              <RefreshCw className="w-3 h-3 animate-spin duration-1000" />
              <span>{lang === "ar" ? "إعادة ضبط المعرض الافتراضي" : "Reset customizer to default sample"}</span>
            </button>

          </div>

        </div>

        {/* Right Side: Showcase Grid Simulation & HTML Output */}
        <div className="lg:col-span-8 space-y-6">
          
          {/* Section Options: Simulation tabs */}
          <div className="bg-neutral-900 border border-neutral-800 rounded-3.5xl p-6 sm:p-8 shadow-md">
            <div className="flex flex-col sm:flex-row items-center justify-between gap-4 border-b border-neutral-800 pb-5 mb-5">
              <div className="flex items-center gap-2.5">
                <div className="p-2 bg-amber-500/10 rounded-xl">
                  <LayoutGrid className="w-5 h-5 text-amber-500" />
                </div>
                <div>
                  <h3 className="text-base font-black text-white">{lang === "ar" ? "المعاينة التفاعلية والتجربة" : "Gallery Real-time Sandbox"}</h3>
                  <p className="text-[10px] text-neutral-400">{lang === "ar" ? "محاكاة فورية لظهور الصور واستجابتها قبل نسخ الكود" : "Simulate breakpoints, PC screens, and hand-held devices"}</p>
                </div>
              </div>

              {/* Simulation Device Selector */}
              <div className="flex items-center gap-1.5 p-1 bg-neutral-950 border border-neutral-800 rounded-xl">
                <button 
                  onClick={() => setSimulateDevice("desktop")}
                  className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer ${simulateDevice === "desktop" ? "bg-amber-500 text-neutral-900 font-extrabold" : "text-neutral-400 hover:text-white"}`}
                >
                  <Monitor className="w-3.5 h-3.5" />
                  <span>{lang === "ar" ? "حاسوب" : "Desktop View"}</span>
                </button>
                <button 
                  onClick={() => setSimulateDevice("mobile")}
                  className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer ${simulateDevice === "mobile" ? "bg-amber-500 text-neutral-900 font-extrabold" : "text-neutral-400 hover:text-white"}`}
                >
                  <Smartphone className="w-3.5 h-3.5" />
                  <span>{lang === "ar" ? "هاتف" : "Mobile View"}</span>
                </button>
              </div>
            </div>

            {/* Dynamic Rendering Container with simulated devices */}
            <div className="flex justify-center bg-neutral-950 rounded-2xl p-4 sm:p-6 overflow-hidden border border-neutral-800" id="sandbox-viewport">
              <div 
                className={`transition-all duration-500 ease-in-out w-full max-w-7xl relative ${simulateDevice === "mobile" ? "max-w-[340px] border-8 border-neutral-800 rounded-[40px] px-4 py-8 bg-[#12100e] shadow-2xl relative" : ""}`}
              >
                {simulateDevice === "mobile" && (
                  <div className="absolute top-2 left-1/2 -translate-x-1/2 w-28 h-4 bg-neutral-800 rounded-full flex items-center justify-around z-25">
                    <span className="w-2 h-2 rounded-full bg-neutral-900"></span>
                    <span className="w-10 h-1.5 bg-neutral-900 rounded-full"></span>
                  </div>
                )}
                
                {/* Images Wrapper Layout inside sandbox */}
                <div 
                  className={`
                    ${layoutStyle === "grid" ? `grid ${getColsClass(simulateDevice === "mobile" ? 1 : columns)} ${getGapClass()}` : ""}
                    ${layoutStyle === "masonry" ? `columns-1 ${simulateDevice === "mobile" ? "columns-1" : `sm:columns-2 lg:columns-${Math.min(4, columns)}`} ${getGapClass() === "gap-0" ? "gap-0" : getGapClass() === "gap-2 sm:gap-3" ? "gap-3" : getGapClass() === "gap-4 sm:gap-6" ? "gap-6" : "gap-10"}` : ""}
                    ${layoutStyle === "slider" ? `flex overflow-x-auto snap-x snap-mandatory ${getGapClass()} py-2 scrollbar-thin` : ""}
                    ${layoutStyle === "hero" ? "flex flex-col gap-6" : ""}
                  `}
                >
                  {images.length === 0 ? (
                    <div className="col-span-full py-16 text-center text-neutral-400 text-xs font-semibold">
                      <ImageIcon className="w-10 h-10 mx-auto opacity-20 text-white mb-2" />
                      <span>{lang === "ar" ? "لم يتم إدخال روابط صور بعد. اكتب رابطاً في اللوحة اليمين للبدء!" : "Empty sandbox. Add your ImgBB image link to begin interactive styling."}</span>
                    </div>
                  ) : (
                    images.map((img) => {
                      let itemClass = `relative overflow-hidden group rounded-xl ${getShadowClass()} bg-neutral-900 border border-neutral-800/80 transition-all duration-300`;
                      if (hoverEffect === "lift") itemClass += " hover:-translate-y-1.5 hover:shadow-xl hover:border-amber-500/10";
                      if (hoverEffect === "scale") itemClass += " hover:scale-[1.03]";
                      
                      let imgClass = "w-full object-cover transition-all duration-500 ease-out";
                      if (hoverEffect === "zoom") imgClass += " group-hover:scale-108";
                      if (hoverEffect === "fade") imgClass += " opacity-90 group-hover:opacity-100";

                      const aspectVal = layoutStyle === "masonry" ? "mb-4 inline-block w-full" : getAspectClass();

                      return (
                        <div 
                          key={img.id}
                          className={`${itemClass} ${layoutStyle === "masonry" ? aspectVal : ""} ${layoutStyle === "slider" ? "flex-shrink-0 w-64" : ""}`}
                        >
                          <div className={`${layoutStyle === "masonry" ? "" : aspectVal} overflow-hidden bg-neutral-800 relative`}>
                            <img 
                              src={img.url} 
                              alt={img.title}
                              loading={isLazyEnabled ? "lazy" : "eager"}
                              referrerPolicy="no-referrer"
                              className={`w-full ${layoutStyle === "masonry" ? "h-auto" : "h-full"} ${imgClass}`}
                            />
                            
                            {/* Delete specific image from live generator only */}
                            <button 
                              onClick={() => handleDeleteImage(img.id)}
                              className="absolute top-2.5 right-2.5 bg-neutral-950/80 hover:bg-red-600 text-neutral-300 hover:text-white p-1.5 rounded-lg opacity-0 group-hover:opacity-100 transition duration-300 z-10 shadow"
                              title={lang === "ar" ? "إزالة من المعاينة" : "Remove from preview"}
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>

                          {/* Dynamic Overlays with detailed title details */}
                          <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/95 via-black/60 to-transparent p-4 flex flex-col justify-end transform translate-y-2 group-hover:translate-y-0 transition duration-300 text-left">
                            <span className="text-[9px] font-bold text-amber-400 tracking-wider uppercase mb-0.5">{img.category || "Showroom"}</span>
                            <h4 className="text-xs font-bold text-white leading-tight">{img.title}</h4>
                            {img.desc && <p className="text-[10px] text-neutral-300 mt-1 line-clamp-2 leading-relaxed">{img.desc}</p>}
                          </div>
                        </div>
                      );
                    })
                  )}
                </div>

                {simulateDevice === "mobile" && (
                  <div className="absolute bottom-1.5 left-1/2 -translate-x-1/2 w-20 h-1 bg-neutral-700 rounded-full"></div>
                )}
              </div>
            </div>
          </div>

          {/* Dynamic Generated Code Window */}
          <div className="bg-neutral-900 border border-neutral-800 rounded-3.5xl p-6 sm:p-8 text-neutral-300 shadow-md">
            <div className="flex flex-col sm:flex-row items-center justify-between gap-4 border-b border-neutral-800 pb-5 mb-5">
              <div className="flex items-center gap-2.5">
                <div className="p-2 bg-amber-500/10 rounded-xl">
                  <Code className="w-5 h-5 text-amber-500" />
                </div>
                <div>
                  <h3 className="text-base font-black text-white">{lang === "ar" ? "الكود البرمجي المولد تلقائياً" : "Auto-Generated Custom Code"}</h3>
                  <p className="text-[10px] text-neutral-400">{lang === "ar" ? "انسخ الكود ولصقه مباشرة في ملف HTML الخاص بموقعك" : "Fully self-contained interactive layouts ready for copy"}</p>
                </div>
              </div>

              {/* Code output style */}
              <div className="flex items-center gap-1.5 p-1 bg-neutral-950 border border-neutral-800 rounded-xl">
                <button 
                  onClick={() => setCodeType("html-css")}
                  className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer ${codeType === "html-css" ? "bg-amber-500 text-neutral-900 font-extrabold" : "text-neutral-400 hover:text-white"}`}
                >
                  HTML & CSS
                </button>
                <button 
                  onClick={() => setCodeType("tailwind")}
                  className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer ${codeType === "tailwind" ? "bg-amber-500 text-neutral-900 font-extrabold" : "text-neutral-400 hover:text-white"}`}
                >
                  Tailwind CSS
                </button>
              </div>
            </div>

            {/* Real Code Blocks with mock highlight colors */}
            <div className="relative rounded-2xl bg-black border border-neutral-800 overflow-hidden font-mono text-[11px] leading-relaxed select-all max-h-[300px] overflow-y-auto">
              <div className="absolute top-2 right-2 flex gap-1 z-10">
                <button 
                  onClick={handleCopyToClipboard}
                  className="bg-neutral-800/90 hover:bg-neutral-700 text-neutral-300 hover:text-white text-[10px] px-3 py-1.5 rounded-lg font-bold flex items-center gap-1 transition"
                >
                  {copySuccess ? <Check className="w-3.5 h-3.5 text-green-400" /> : <Copy className="w-3.5 h-3.5" />}
                  <span>{copySuccess ? (lang === "ar" ? "تم النسخ!" : "Copied!") : (lang === "ar" ? "نسخ الكود" : "Copy Code")}</span>
                </button>
                <button 
                  onClick={handleDownloadFile}
                  className="bg-amber-500 hover:bg-amber-600 text-neutral-900 text-[10px] px-3 py-1.5 rounded-lg font-extrabold flex items-center gap-1 transition"
                  title={lang === "ar" ? "تحميل كملف جاهز" : "Download ready HTML"}
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>{lang === "ar" ? "تحميل HTML" : "Save HTML"}</span>
                </button>
              </div>

              {/* Mock code highlighted styling lines */}
              <pre className="p-4 sm:p-6 text-left whitespace-pre text-neutral-300 overflow-x-auto">
                <code>{generateCodeString()}</code>
              </pre>
            </div>

            {/* Speed Advantage Callout */}
            <div className="mt-5 grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
              <div className="bg-[#1c221a] border border-[#2d3a24] text-neutral-300 p-4 rounded-xl flex items-start gap-3">
                <div className="w-6 h-6 rounded-full bg-[#3d5130] text-[#76a551] flex items-center justify-center flex-shrink-0 font-extrabold">✓</div>
                <div className="space-y-1">
                  <h4 className="font-bold text-white">{lang === "ar" ? "سرعة التحميل الفورية (Lazy Load)" : "Fast E-commerce Response Times"}</h4>
                  <p className="text-[#a0b095] leading-normal">{lang === "ar" ? "تأثير loading='lazy' يمنع المتصفح من تحميل الصور البعيدة عن الشاشة إلا عندما يبدأ المستخدم بالنزول إليها، مما يوفر بيانات الهواتف ويسرع مؤشرات الـ Web Vitals." : "Prevents browser from loading below-fold cards until reader scrolls, preserving cellular data and speeding performance"}</p>
                </div>
              </div>
              <div className="bg-[#171412] border border-neutral-800 text-neutral-300 p-4 rounded-xl flex items-start gap-3">
                <div className="w-6 h-6 rounded-full bg-neutral-900 border border-neutral-800 text-amber-500 flex items-center justify-center flex-shrink-0 font-extrabold">i</div>
                <div className="space-y-1">
                  <h4 className="font-bold text-white">{lang === "ar" ? "تنسيقات فنية مغربية راقية" : "Fully Responsive Layouts"}</h4>
                  <p className="text-neutral-400 leading-normal">{lang === "ar" ? "الكود يدعم تخطيطات Grid مرنة تتعدل بسلاسة لتعرض عموداً واحداً في الجوال للحفاظ على تفاصيل الوسائد والأفرشة وتزداد الأعمدة تلقائياً على الشاشات الكبيرة." : "Wraps from beautiful full portrait items on touch screens to modular grids on computers."}</p>
                </div>
              </div>
            </div>

          </div>

        </div>

      </div>

    </div>
  );
}
