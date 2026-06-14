export interface Product {
  id: string;
  name: string;
  nameEn: string;
  category: string;
  categoryEn: string;
  description: string;
  descriptionEn: string;
  price: number;
  features: string[];
  dimensions?: string;
  customizable: boolean;
  image?: string; // Base64 uploaded image or default pattern
  iconName: "Bed" | "Sparkles" | "Layers" | "Moon" | "Shield";
}

export interface CustomMattress {
  length: number; // cm
  width: number; // cm
  height: number; // cm
  density: "medical" | "luxury" | "comfort";
  fabric: "cotton" | "velvet" | "silk" | "anti-dust-mite";
  quantity: number;
  specialInstructions?: string;
}

export interface CartItem {
  id: string;
  product: Product;
  quantity: number;
  customDetails?: CustomMattress;
  selectedSpecs?: {
    dimensions?: string;
    fabric?: string;
  };
}

export interface OrderDetails {
  customerName: string;
  customerPhone: string;
  customerCity: string;
  deliveryAddress: string;
  paymentMethod: "cash_on_delivery" | "bank_transfer";
  items: CartItem[];
  totalAmount: number;
}

export interface ShowroomImage {
  id: string;
  image: string;
  titleAr: string;
  titleEn: string;
  descAr?: string;
  descEn?: string;
}
