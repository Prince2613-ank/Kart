import { and, eq, isNull } from "drizzle-orm";
import { pgPool } from "../lib/clients.js";
import { hashSecretValue } from "../modules/auth/password.js";
import { db } from "./client.js";
import {
  addresses,
  categories,
  coupons,
  inventory,
  pageWidgets,
  pincodeServiceability,
  productQuestions,
  products,
  productVariants,
  reviews,
  sellers,
  users,
} from "./schema/index.js";

async function main() {
  console.info("[db:seed] Seeding Kart database...");
  const defaultDemoPasswordHash = hashSecretValue("Kart@1234");

  // 1. Users (Customer, Seller, Admin)
  const [customer, sellerUserA, sellerUserB, adminUser] = await db
    .insert(users)
    .values([
      {
        email: "customer@kart.local",
        phone: "+919876543210",
        name: "Aarav Sharma",
        passwordHash: defaultDemoPasswordHash,
        role: "CUSTOMER",
      },
      {
        email: "seller@kart.local",
        phone: "+919876543211",
        name: "RetailNet India",
        passwordHash: defaultDemoPasswordHash,
        role: "SELLER",
      },
      {
        email: "supercomnet@kart.local",
        phone: "+919876543212",
        name: "SuperComNet",
        passwordHash: defaultDemoPasswordHash,
        role: "SELLER",
      },
      {
        email: "admin@kart.local",
        phone: "+919876543213",
        name: "Kart Admin",
        passwordHash: defaultDemoPasswordHash,
        role: "ADMIN",
      },
    ])
    .onConflictDoNothing({ target: users.email })
    .returning();

  // Backfill demo password for already-seeded accounts that have no password set yet
  for (const demoEmail of [
    "customer@kart.local",
    "seller@kart.local",
    "supercomnet@kart.local",
    "admin@kart.local",
  ]) {
    await db
      .update(users)
      .set({ passwordHash: defaultDemoPasswordHash })
      .where(and(eq(users.email, demoEmail), isNull(users.passwordHash)));
  }

  const existingCustomer =
    customer ??
    (await db.query.users.findFirst({ where: (u, { eq }) => eq(u.email, "customer@kart.local") }))!;
  const existingSellerA =
    sellerUserA ??
    (await db.query.users.findFirst({ where: (u, { eq }) => eq(u.email, "seller@kart.local") }))!;
  const existingSellerB =
    sellerUserB ??
    (await db.query.users.findFirst({
      where: (u, { eq }) => eq(u.email, "supercomnet@kart.local"),
    }))!;
  void adminUser;

  // 2. Customer Address
  const existingAddresses = await db.query.addresses.findMany({
    where: (a, { eq }) => eq(a.userId, existingCustomer.id),
  });
  if (existingAddresses.length === 0) {
    await db.insert(addresses).values({
      userId: existingCustomer.id,
      fullName: "Aarav Sharma",
      phone: "+919876543210",
      pincode: "560001",
      line1: "42 MG Road, Ashok Nagar",
      line2: "Near Metro Station",
      city: "Bengaluru",
      state: "Karnataka",
      addressType: "HOME",
      isDefault: true,
    });
  }

  // 3. Sellers
  await db
    .insert(sellers)
    .values([
      {
        userId: existingSellerA.id,
        storeName: "RetailNet Official",
        gstin: "29AAACR5055K1Z8",
        ratingAvg: "4.70",
        isVerified: true,
        warehousePincode: "560100",
      },
      {
        userId: existingSellerB.id,
        storeName: "SuperComNet",
        gstin: "27AAACS1234F1Z2",
        ratingAvg: "4.60",
        isVerified: true,
        warehousePincode: "400001",
      },
    ])
    .onConflictDoNothing({ target: sellers.userId });

  const sellerRows = await db.select().from(sellers);
  const sellerA = sellerRows.find((s) => s.storeName === "RetailNet Official") ?? sellerRows[0]!;
  const sellerB = sellerRows.find((s) => s.storeName === "SuperComNet") ?? sellerRows[0]!;

  // 4. Categories
  const categoryData = [
    {
      name: "Mobiles",
      slug: "mobiles",
      imageUrl: "/images/categories/mobiles.jpg",
      displayOrder: 1,
    },
    {
      name: "Laptops",
      slug: "laptops",
      imageUrl: "/images/categories/laptops.jpg",
      displayOrder: 2,
    },
    {
      name: "Electronics",
      slug: "electronics",
      imageUrl: "/images/categories/electronics.jpg",
      displayOrder: 3,
    },
    {
      name: "Fashion",
      slug: "fashion",
      imageUrl: "/images/categories/fashion.jpg",
      displayOrder: 4,
    },
    {
      name: "Home & Appliances",
      slug: "appliances",
      imageUrl: "/images/categories/appliances.png",
      displayOrder: 5,
    },
  ];
  for (const cat of categoryData) {
    await db
      .insert(categories)
      .values(cat)
      .onConflictDoUpdate({
        target: categories.slug,
        set: { name: cat.name, imageUrl: cat.imageUrl, displayOrder: cat.displayOrder },
      });
  }
  const allCategories = await db.select().from(categories);
  const catMap = new Map(allCategories.map((c) => [c.slug, c.id]));

  // 5. Products + Variants + Inventory
  const catalogSeed: Array<{
    categorySlug: string;
    brand: string;
    title: string;
    slug: string;
    description: string;
    highlights: string[];
    specs: Record<string, Record<string, string>>;
    ratingAvg: string;
    ratingCount: number;
    variants: Array<{
      sku: string;
      title: string;
      slug: string;
      attributes: Record<string, string>;
      mrpPaise: number;
      sellingPricePaise: number;
      stock: number;
      sellerId: string;
      images: string[];
    }>;
  }> = [
    {
      categorySlug: "mobiles",
      brand: "Apple",
      title: "Apple iPhone 16",
      slug: "apple-iphone-16",
      description: "iPhone 16 with A18 Bionic chip, 48MP Fusion camera, and Camera Control.",
      highlights: [
        "128 GB / 256 GB ROM",
        "15.49 cm (6.1 inch) Super Retina XDR Display",
        "48MP + 12MP | 12MP Front Camera",
        "A18 Chip, 6 Core Processor",
      ],
      specs: {
        General: { "Model Name": "iPhone 16", "SIM Type": "Dual Sim(Nano + eSIM)" },
        Display: { "Display Size": "15.49 cm (6.1 inch)", Resolution: "2556 x 1179 Pixels" },
        Processor: { Processor: "A18 Chip", Cores: "Hexa Core" },
      },
      ratingAvg: "4.70",
      ratingCount: 1842,
      variants: [
        {
          sku: "IPH16-BLK-128",
          title: "Apple iPhone 16 (Black, 128 GB)",
          slug: "apple-iphone-16-black-128gb",
          attributes: { Color: "Black", Storage: "128 GB" },
          mrpPaise: 7990000,
          sellingPricePaise: 6999900,
          stock: 25,
          sellerId: sellerA.id,
          images: ["/images/products/iph16-blk.jpg", "/images/products/iph16-blu.jpg"],
        },
        {
          sku: "IPH16-BLU-256",
          title: "Apple iPhone 16 (Ultramarine, 256 GB)",
          slug: "apple-iphone-16-ultramarine-256gb",
          attributes: { Color: "Ultramarine", Storage: "256 GB" },
          mrpPaise: 8990000,
          sellingPricePaise: 7999900,
          stock: 15,
          sellerId: sellerA.id,
          images: ["/images/products/iph16-blu.jpg", "/images/products/iph16-blk.jpg"],
        },
      ],
    },
    {
      categorySlug: "mobiles",
      brand: "Samsung",
      title: "Samsung Galaxy S24 5G",
      slug: "samsung-galaxy-s24-5g",
      description: "Galaxy AI flagship with Dynamic AMOLED 2X 120Hz display and ProVisual Engine.",
      highlights: [
        "8 GB RAM | 256 GB ROM",
        "15.75 cm (6.2 inch) Full HD+ Display",
        "50MP + 10MP + 12MP | 12MP Front Camera",
        "4000 mAh Battery",
      ],
      specs: {
        General: { "Model Name": "Galaxy S24 5G", "Browse Type": "Smartphones" },
        Memory: { RAM: "8 GB", "Internal Storage": "256 GB" },
      },
      ratingAvg: "4.50",
      ratingCount: 940,
      variants: [
        {
          sku: "S24-ONYX-256",
          title: "Samsung Galaxy S24 5G (Onyx Black, 256 GB)",
          slug: "samsung-galaxy-s24-onyx-black-256gb",
          attributes: { Color: "Onyx Black", Storage: "256 GB" },
          mrpPaise: 7999900,
          sellingPricePaise: 6299900,
          stock: 20,
          sellerId: sellerB.id,
          images: ["/images/products/s24-onyx.jpg"],
        },
      ],
    },
    {
      categorySlug: "mobiles",
      brand: "Nothing",
      title: "Nothing Phone (2a) 5G",
      slug: "nothing-phone-2a-5g",
      description: "Glyph Interface smartphone powered by MediaTek Dimensity 7200 Pro.",
      highlights: [
        "8 GB RAM | 128 GB ROM",
        "17.02 cm (6.7 inch) AMOLED Display",
        "50MP + 50MP | 32MP Front Camera",
        "5000 mAh Battery",
      ],
      specs: {
        General: { "Model Name": "Phone (2a)", "In The Box": "Handset, Type-C Cable" },
        Memory: { RAM: "8 GB", Storage: "128 GB" },
      },
      ratingAvg: "4.40",
      ratingCount: 3120,
      variants: [
        {
          sku: "NTH2A-BLK-128",
          title: "Nothing Phone (2a) 5G (Black, 128 GB)",
          slug: "nothing-phone-2a-black-128gb",
          attributes: { Color: "Black", Storage: "128 GB" },
          mrpPaise: 2599900,
          sellingPricePaise: 2199900,
          stock: 40,
          sellerId: sellerA.id,
          images: ["/images/products/nth2a-blk.jpg", "/images/products/nth2a-wht.jpg"],
        },
        {
          sku: "NTH2A-WHT-256",
          title: "Nothing Phone (2a) 5G (Milk White, 256 GB)",
          slug: "nothing-phone-2a-white-256gb",
          attributes: { Color: "White", Storage: "256 GB" },
          mrpPaise: 2799900,
          sellingPricePaise: 2399900,
          stock: 1, // Ideal for Phase 5 concurrency race-condition testing!
          sellerId: sellerA.id,
          images: ["/images/products/nth2a-wht.jpg", "/images/products/nth2a-blk.jpg"],
        },
      ],
    },
    {
      categorySlug: "laptops",
      brand: "Apple",
      title: "Apple MacBook Air M3",
      slug: "apple-macbook-air-m3",
      description: "Supercharged by the M3 chip with up to 18 hours of battery life.",
      highlights: [
        "Apple M3 8-Core CPU",
        "16 GB Unified Memory | 512 GB SSD",
        "13.6 inch Liquid Retina Display",
        "Lightweight 1.24 kg Aluminum Body",
      ],
      specs: {
        General: { Series: "MacBook Air", Color: "Midnight" },
        Processor: { Processor: "Apple M3", RAM: "16 GB", SSD: "512 GB" },
      },
      ratingAvg: "4.80",
      ratingCount: 620,
      variants: [
        {
          sku: "MBA-M3-MID-512",
          title: "Apple MacBook Air M3 (Midnight, 16 GB / 512 GB SSD)",
          slug: "apple-macbook-air-m3-midnight-512gb",
          attributes: { Color: "Midnight", RAM: "16 GB", Storage: "512 GB SSD" },
          mrpPaise: 13490000,
          sellingPricePaise: 11499000,
          stock: 10,
          sellerId: sellerA.id,
          images: ["/images/products/mba-m3.jpg", "/images/products/mba-m3-angle2.jpg"],
        },
      ],
    },
    {
      categorySlug: "electronics",
      brand: "Sony",
      title: "Sony WH-1000XM5 Wireless ANC Headphones",
      slug: "sony-wh-1000xm5",
      description: "Industry-leading noise cancellation with 8 microphones and 30-hour battery.",
      highlights: [
        "Bluetooth 5.2 Multipoint Connection",
        "30 Hours Battery Life + Quick Charge",
        "Active Noise Cancellation (ANC)",
      ],
      specs: {
        General: { Type: "Over Ear", Connectivity: "Bluetooth + 3.5mm" },
      },
      ratingAvg: "4.60",
      ratingCount: 1150,
      variants: [
        {
          sku: "SONY-XM5-BLK",
          title: "Sony WH-1000XM5 Wireless Headphones (Black)",
          slug: "sony-wh-1000xm5-black",
          attributes: { Color: "Black" },
          mrpPaise: 3499000,
          sellingPricePaise: 2499000,
          stock: 18,
          sellerId: sellerB.id,
          images: ["/images/products/sony-xm5.jpg"],
        },
      ],
    },
    {
      categorySlug: "fashion",
      brand: "Puma",
      title: "Puma Velocity Nitro Running Shoes",
      slug: "puma-velocity-nitro-running-shoes",
      description: "Responsive NITRO foam cushioning built for daily road running.",
      highlights: ["Breathable Engineered Mesh", "NITRO Foam Midsole", "PUMAGRIP Rubber Outsole"],
      specs: {
        General: { "Ideal For": "Men", Occasion: "Sports & Running" },
      },
      ratingAvg: "4.30",
      ratingCount: 540,
      variants: [
        {
          sku: "PUMA-VN-BLK-9",
          title: "Puma Velocity Nitro Running Shoes (Black, UK 9)",
          slug: "puma-velocity-nitro-black-uk9",
          attributes: { Color: "Black", Size: "UK 9" },
          mrpPaise: 1199900,
          sellingPricePaise: 599900,
          stock: 30,
          sellerId: sellerB.id,
          images: ["/images/products/puma-vn.jpg"],
        },
      ],
    },
    {
      categorySlug: "appliances",
      brand: "LG",
      title: "LG 7 kg 5 Star Direct Drive Front Load Washing Machine",
      slug: "lg-7kg-front-load-washing-machine",
      description: "Inverter Direct Drive motor with Steam wash for hygienic fabric care.",
      highlights: ["7 kg Capacity", "5 Star Energy Rating", "1200 RPM Spin Speed"],
      specs: {
        General: { "Washing Method": "Tumble", "In-built Heater": "Yes" },
      },
      ratingAvg: "4.50",
      ratingCount: 830,
      variants: [
        {
          sku: "LG-WM-7KG-SLV",
          title: "LG 7 kg Front Load Washing Machine (Middle Black)",
          slug: "lg-7kg-front-load-washing-machine-black",
          attributes: { Capacity: "7 kg", Color: "Middle Black" },
          mrpPaise: 4399000,
          sellingPricePaise: 2899000,
          stock: 8,
          sellerId: sellerA.id,
          images: ["/images/products/lg-wm.jpg"],
        },
      ],
    },
  ];

  for (const item of catalogSeed) {
    const categoryId = catMap.get(item.categorySlug);
    if (!categoryId) continue;

    await db
      .insert(products)
      .values({
        categoryId,
        brand: item.brand,
        title: item.title,
        slug: item.slug,
        description: item.description,
        highlights: item.highlights,
        specs: item.specs,
        ratingAvg: item.ratingAvg,
        ratingCount: item.ratingCount,
        isAssured: true,
      })
      .onConflictDoNothing({ target: products.slug });

    const prod = await db.query.products.findFirst({
      where: (p, { eq }) => eq(p.slug, item.slug),
    });
    if (!prod) continue;

    for (const v of item.variants) {
      await db
        .insert(productVariants)
        .values({
          productId: prod.id,
          sellerId: v.sellerId,
          sku: v.sku,
          title: v.title,
          slug: v.slug,
          attributes: v.attributes,
          mrpPaise: v.mrpPaise,
          sellingPricePaise: v.sellingPricePaise,
          images: v.images,
          isActive: true,
        })
        .onConflictDoUpdate({
          target: productVariants.sku,
          set: { images: v.images },
        });

      const variantRow = await db.query.productVariants.findFirst({
        where: (pv, { eq }) => eq(pv.sku, v.sku),
      });
      if (!variantRow) continue;

      await db
        .insert(inventory)
        .values({
          variantId: variantRow.id,
          availableQty: v.stock,
          reservedQty: 0,
          warehousePincode: "560100",
        })
        .onConflictDoNothing({ target: inventory.variantId });
    }
  }

  // 6. Sample Review
  const iphoneProduct = await db.query.products.findFirst({
    where: (p, { eq }) => eq(p.slug, "apple-iphone-16"),
  });
  if (iphoneProduct) {
    const existingReviews = await db.query.reviews.findMany({
      where: (r, { eq }) => eq(r.productId, iphoneProduct.id),
    });
    if (existingReviews.length === 0) {
      await db.insert(reviews).values({
        productId: iphoneProduct.id,
        userId: existingCustomer.id,
        rating: 5,
        title: "Terrific upgrade & super fast delivery",
        comment: "Camera control button is super handy and battery easily lasts a full day.",
        isVerifiedPurchase: true,
      });
    }
  }

  // 7. Pincode Serviceability
  await db
    .insert(pincodeServiceability)
    .values([
      {
        pincode: "560001",
        city: "Bengaluru",
        state: "Karnataka",
        deliveryDays: 1,
        codAvailable: true,
      },
      {
        pincode: "400001",
        city: "Mumbai",
        state: "Maharashtra",
        deliveryDays: 2,
        codAvailable: true,
      },
      { pincode: "110001", city: "New Delhi", state: "Delhi", deliveryDays: 2, codAvailable: true },
      {
        pincode: "700001",
        city: "Kolkata",
        state: "West Bengal",
        deliveryDays: 3,
        codAvailable: true,
      },
      {
        pincode: "600001",
        city: "Chennai",
        state: "Tamil Nadu",
        deliveryDays: 2,
        codAvailable: true,
      },
      {
        pincode: "194101",
        city: "Leh",
        state: "Ladakh",
        deliveryDays: 7,
        codAvailable: false,
      },
    ])
    .onConflictDoNothing({ target: pincodeServiceability.pincode });

  // 7b. Coupons & Customer Q&A
  await db
    .insert(coupons)
    .values([
      {
        code: "KART10",
        title: "10% Instant Coupon",
        description: "Save 10% up to ₹2,000 on orders ₹999 or above",
        discountType: "PERCENT",
        discountValue: 10,
        maxDiscountPaise: 200000,
        minOrderPaise: 99900,
        isActive: true,
      },
      {
        code: "FESTIVE500",
        title: "Flat ₹500 Festive Off",
        description: "Flat ₹500 instant savings on orders ₹4,999+",
        discountType: "FLAT",
        discountValue: 50000,
        maxDiscountPaise: 50000,
        minOrderPaise: 499900,
        isActive: true,
      },
      {
        code: "PLUS250",
        title: "Kart Plus Member ₹250 Off",
        description: "Flat ₹250 off on orders ₹1,999+",
        discountType: "FLAT",
        discountValue: 25000,
        maxDiscountPaise: 25000,
        minOrderPaise: 199900,
        isActive: true,
      },
    ])
    .onConflictDoNothing({ target: coupons.code });

  if (iphoneProduct) {
    const existingQa = await db.query.productQuestions.findMany({
      where: (q, { eq: qEq }) => qEq(q.productId, iphoneProduct.id),
    });
    if (existingQa.length === 0) {
      await db.insert(productQuestions).values([
        {
          productId: iphoneProduct.id,
          userId: existingCustomer.id,
          question: "Does it support 5G dual SIM with Jio and Airtel in India?",
          answer: "Yes, it supports Dual SIM (1 Nano SIM + 1 eSIM) on all Indian 5G bands.",
          answeredByName: "RetailNet Official",
          helpfulCount: 19,
          answeredAt: new Date(),
        },
        {
          productId: iphoneProduct.id,
          userId: existingCustomer.id,
          question: "Is a USB-C power adapter included inside the box?",
          answer:
            "Inside the box you get the handset, USB-C woven charge cable (1m), and documentation. Power adapter is sold separately.",
          answeredByName: "RetailNet Official",
          helpfulCount: 12,
          answeredAt: new Date(),
        },
      ]);
    }
  }

  // 8. Server-Driven UI (MultiWidget) Homepage Config
  const heroBanners = [
    {
      title: "iPhone 16 Festive Offer",
      subtitle: "Starting ₹69,999 with Instant Bank Discount",
      href: "/search?q=iphone",
      bg: "#2874F0",
      imageUrl: "/images/banners/big-saving-days.png",
    },
    {
      title: "Best of Electronics & Audio",
      subtitle: "Up to 40% Off on Sony, Apple & More",
      href: "/search?category=electronics",
      bg: "#172337",
      imageUrl: "/images/banners/electronics-sale.png",
    },
  ];

  const existingWidgets = await db.query.pageWidgets.findMany({
    where: (w, { eq: wEq }) => wEq(w.pageSlug, "home"),
  });
  if (existingWidgets.length === 0) {
    await db.insert(pageWidgets).values([
      {
        pageSlug: "home",
        position: 1,
        widgetType: "CATEGORY_STRIP",
        title: "Top Categories",
        config: {
          categories: categoryData,
        },
        isActive: true,
      },
      {
        pageSlug: "home",
        position: 2,
        widgetType: "HERO_CAROUSEL",
        title: "Big Saving Days",
        config: {
          banners: heroBanners,
        },
        isActive: true,
      },
      {
        pageSlug: "home",
        position: 3,
        widgetType: "DEALS_ROW",
        title: "Best of Mobiles & Electronics",
        config: {
          categorySlugs: ["mobiles", "electronics", "laptops"],
          limit: 6,
        },
        isActive: true,
      },
      {
        pageSlug: "home",
        position: 4,
        widgetType: "BANK_OFFER_STRIP",
        title: "Bank Offers",
        config: {
          text: "10% Instant Discount on HDFC & Axis Bank Credit Cards | Use code KART10 at Checkout",
        },
        isActive: true,
      },
      {
        pageSlug: "home",
        position: 5,
        widgetType: "GRID_4X4",
        title: "Top Deals on Fashion, Appliances & Tech",
        config: {
          categorySlugs: ["fashion", "appliances", "mobiles", "electronics"],
          limit: 8,
          viewAllHref: "/search",
        },
        isActive: true,
      },
    ]);
  } else {
    const catWidget = existingWidgets.find((w) => w.widgetType === "CATEGORY_STRIP");
    if (catWidget) {
      await db
        .update(pageWidgets)
        .set({ config: { categories: categoryData } })
        .where(eq(pageWidgets.id, catWidget.id));
    }
    const heroWidget = existingWidgets.find((w) => w.widgetType === "HERO_CAROUSEL");
    if (heroWidget) {
      await db
        .update(pageWidgets)
        .set({ config: { banners: heroBanners } })
        .where(eq(pageWidgets.id, heroWidget.id));
    }
    if (!existingWidgets.some((w) => w.widgetType === "GRID_4X4")) {
      await db.insert(pageWidgets).values({
        pageSlug: "home",
        position: 5,
        widgetType: "GRID_4X4",
        title: "Top Deals on Fashion, Appliances & Tech",
        config: {
          categorySlugs: ["fashion", "appliances", "mobiles", "electronics"],
          limit: 8,
          viewAllHref: "/search",
        },
        isActive: true,
      });
    }
  }

  console.info("[db:seed] Seed completed successfully.");
  await pgPool.end();
}

main().catch(async (err) => {
  console.error("[db:seed] Seed failed:", err);
  await pgPool.end();
  process.exit(1);
});
