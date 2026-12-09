import crypto from "node:crypto";
import { and, eq, isNull } from "drizzle-orm";
import { closeAllClients } from "../lib/clients.js";
import { hashSecretValue } from "../modules/auth/password.js";
import { clickhouse, ensureClickHouseSchema, recordAnalyticsEvent } from "./clickhouse.js";
import { identityDb, inventoryDb } from "./client.js";
import { ensureMongoIndexes, getMongoCollections } from "./mongo.js";
import { ensureNeo4jSchema, recordPurchaseGraph } from "./neo4j.js";
import { addresses, inventory, pincodeServiceability, sellers, users } from "./schema/index.js";

async function main() {
  console.info("[db:seed] Seeding Kart polyglot engines...");
  const defaultDemoPasswordHash = hashSecretValue("Kart@1234");

  // 1. Identity DB (PostgreSQL): Users (Customer, Seller, Admin)
  const [customer, sellerUserA, sellerUserB, adminUser] = await identityDb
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

  for (const demoEmail of [
    "customer@kart.local",
    "seller@kart.local",
    "supercomnet@kart.local",
    "admin@kart.local",
  ]) {
    await identityDb
      .update(users)
      .set({ passwordHash: defaultDemoPasswordHash })
      .where(and(eq(users.email, demoEmail), isNull(users.passwordHash)));
  }

  const existingCustomer =
    customer ??
    (await identityDb.query.users.findFirst({
      where: (u, { eq: eqFn }) => eqFn(u.email, "customer@kart.local"),
    }))!;
  const existingSellerA =
    sellerUserA ??
    (await identityDb.query.users.findFirst({
      where: (u, { eq: eqFn }) => eqFn(u.email, "seller@kart.local"),
    }))!;
  const existingSellerB =
    sellerUserB ??
    (await identityDb.query.users.findFirst({
      where: (u, { eq: eqFn }) => eqFn(u.email, "supercomnet@kart.local"),
    }))!;
  void adminUser;

  // 2. Identity DB: Customer Default Address
  const existingAddresses = await identityDb.query.addresses.findMany({
    where: (a, { eq: eqFn }) => eqFn(a.userId, existingCustomer.id),
  });
  if (existingAddresses.length === 0) {
    await identityDb.insert(addresses).values({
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

  // 3. Identity DB: Sellers
  await identityDb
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

  const sellerRows = await identityDb.select().from(sellers);
  const sellerA = sellerRows.find((s) => s.storeName === "RetailNet Official") ?? sellerRows[0]!;
  const sellerB = sellerRows.find((s) => s.storeName === "SuperComNet") ?? sellerRows[0]!;

  // 4. MongoDB Catalog Engine: Categories, Products, Variants, Reviews, Coupons, Q&A, PageWidgets
  await ensureMongoIndexes();
  const cols = await getMongoCollections();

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

  const catMap = new Map<string, string>();
  for (const cat of categoryData) {
    const existing = await cols.categories.findOne({ slug: cat.slug });
    const categoryId = existing?._id ?? crypto.randomUUID();
    await cols.categories.updateOne(
      { slug: cat.slug },
      {
        $set: {
          name: cat.name,
          slug: cat.slug,
          parentId: null,
          imageUrl: cat.imageUrl,
          displayOrder: cat.displayOrder,
        },
        $setOnInsert: { _id: categoryId },
      },
      { upsert: true }
    );
    catMap.set(cat.slug, categoryId);
  }

  // 5. Products + Variants (MongoDB) + Inventory (Inventory PostgreSQL DB)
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
      description:
        "Apple iPhone 16 with A18 chip, 48MP Fusion camera, Camera Control, and Super Retina XDR display.",
      highlights: [
        "128 GB ROM",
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
          stock: 1, // Ideal for concurrency race-condition testing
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

  const productIdsBySlug = new Map<string, string>();
  const variantIdsBySku = new Map<string, string>();
  const now = new Date();

  for (const item of catalogSeed) {
    const categoryId = catMap.get(item.categorySlug);
    if (!categoryId) continue;

    const existingProd = await cols.products.findOne({ slug: item.slug });
    const productId = existingProd?._id ?? crypto.randomUUID();
    await cols.products.updateOne(
      { slug: item.slug },
      {
        $set: {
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
          updatedAt: now,
        },
        $setOnInsert: {
          _id: productId,
          createdAt: now,
        },
      },
      { upsert: true }
    );
    productIdsBySlug.set(item.slug, productId);

    for (const v of item.variants) {
      const existingVar = await cols.productVariants.findOne({ sku: v.sku });
      const variantId = existingVar?._id ?? crypto.randomUUID();
      await cols.productVariants.updateOne(
        { sku: v.sku },
        {
          $set: {
            productId,
            sellerId: v.sellerId,
            sku: v.sku,
            title: v.title,
            slug: v.slug,
            attributes: v.attributes,
            mrpPaise: v.mrpPaise,
            sellingPricePaise: v.sellingPricePaise,
            images: v.images,
            isActive: true,
          },
          $setOnInsert: {
            _id: variantId,
            createdAt: now,
          },
        },
        { upsert: true }
      );
      variantIdsBySku.set(v.sku, variantId);

      // Seed stock in isolated Inventory PostgreSQL DB
      await inventoryDb
        .insert(inventory)
        .values({
          variantId,
          availableQty: v.stock,
          reservedQty: 0,
          warehousePincode: "560100",
        })
        .onConflictDoNothing({ target: inventory.variantId });
    }
  }

  // 6. Sample Review & Q&A in MongoDB
  const iphoneProductId = productIdsBySlug.get("apple-iphone-16");
  if (iphoneProductId) {
    const existingReviews = await cols.reviews.countDocuments({ productId: iphoneProductId });
    if (existingReviews === 0) {
      await cols.reviews.insertOne({
        _id: crypto.randomUUID(),
        productId: iphoneProductId,
        userId: existingCustomer.id,
        rating: 5,
        title: "Terrific upgrade & super fast delivery",
        comment: "Camera control button is super handy and battery easily lasts a full day.",
        isVerifiedPurchase: true,
        helpfulCount: 14,
        createdAt: now,
      });
    }

    const existingQa = await cols.productQuestions.countDocuments({ productId: iphoneProductId });
    if (existingQa === 0) {
      await cols.productQuestions.insertMany([
        {
          _id: crypto.randomUUID(),
          productId: iphoneProductId,
          userId: existingCustomer.id,
          question: "Does it support 5G dual SIM with Jio and Airtel in India?",
          answer: "Yes, it supports Dual SIM (1 Nano SIM + 1 eSIM) on all Indian 5G bands.",
          answeredByName: "RetailNet Official",
          helpfulCount: 19,
          createdAt: now,
          answeredAt: now,
        },
        {
          _id: crypto.randomUUID(),
          productId: iphoneProductId,
          userId: existingCustomer.id,
          question: "Is a USB-C power adapter included inside the box?",
          answer:
            "Inside the box you get the handset, USB-C woven charge cable (1m), and documentation. Power adapter is sold separately.",
          answeredByName: "RetailNet Official",
          helpfulCount: 12,
          createdAt: now,
          answeredAt: now,
        },
      ]);
    }
  }

  // 7. Inventory DB: Pincode Serviceability
  await inventoryDb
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

  // 7b. MongoDB: Coupons
  const seedCoupons = [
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
  ];
  for (const c of seedCoupons) {
    await cols.coupons.updateOne(
      { code: c.code },
      {
        $set: c,
        $setOnInsert: { _id: crypto.randomUUID(), createdAt: now },
      },
      { upsert: true }
    );
  }

  // 8. MongoDB: Server-Driven UI (MultiWidget) Homepage Config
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

  const widgetSeed = [
    {
      pageSlug: "home",
      position: 1,
      widgetType: "CATEGORY_STRIP" as const,
      title: "Top Categories",
      config: { categories: categoryData },
      isActive: true,
      startsAt: null,
      endsAt: null,
    },
    {
      pageSlug: "home",
      position: 2,
      widgetType: "HERO_CAROUSEL" as const,
      title: "Big Saving Days",
      config: { banners: heroBanners },
      isActive: true,
      startsAt: null,
      endsAt: null,
    },
    {
      pageSlug: "home",
      position: 3,
      widgetType: "DEALS_ROW" as const,
      title: "Best of Mobiles & Electronics",
      config: { categorySlugs: ["mobiles", "electronics", "laptops"], limit: 6 },
      isActive: true,
      startsAt: null,
      endsAt: null,
    },
    {
      pageSlug: "home",
      position: 4,
      widgetType: "BANK_OFFER_STRIP" as const,
      title: "Bank Offers",
      config: {
        text: "10% Instant Discount on HDFC & Axis Bank Credit Cards | Use code KART10 at Checkout",
      },
      isActive: true,
      startsAt: null,
      endsAt: null,
    },
    {
      pageSlug: "home",
      position: 5,
      widgetType: "GRID_4X4" as const,
      title: "Top Deals on Fashion, Appliances & Tech",
      config: {
        categorySlugs: ["fashion", "appliances", "mobiles", "electronics"],
        limit: 8,
        viewAllHref: "/search",
      },
      isActive: true,
      startsAt: null,
      endsAt: null,
    },
  ];

  for (const w of widgetSeed) {
    await cols.pageWidgets.updateOne(
      { pageSlug: w.pageSlug, position: w.position },
      {
        $set: w,
        $setOnInsert: { _id: crypto.randomUUID() },
      },
      { upsert: true }
    );
  }

  // 9. ClickHouse OLAP: Baseline Telemetry Events (only when empty)
  await ensureClickHouseSchema();
  try {
    const countRes = await clickhouse.query({
      query: "SELECT count() AS cnt FROM analytics_events",
      format: "JSONEachRow",
    });
    const rows = (await countRes.json()) as Array<{ cnt: string }>;
    if (Number(rows[0]?.cnt ?? 0) === 0) {
      const iphoneVariantId = variantIdsBySku.get("IPH16-BLK-128");
      const sonyProductId = productIdsBySlug.get("sony-wh-1000xm5");
      const sonyVariantId = variantIdsBySku.get("SONY-XM5-BLK");
      const mbaProductId = productIdsBySlug.get("apple-macbook-air-m3");

      await Promise.all([
        recordAnalyticsEvent({
          eventType: "PRODUCT_VIEWED",
          userId: existingCustomer.id,
          sellerId: sellerA.id,
          productId: iphoneProductId,
          variantId: iphoneVariantId,
        }),
        recordAnalyticsEvent({
          eventType: "PRODUCT_VIEWED",
          userId: existingCustomer.id,
          sellerId: sellerA.id,
          productId: mbaProductId,
          variantId: variantIdsBySku.get("MBA-M3-MID-512"),
        }),
        recordAnalyticsEvent({
          eventType: "PRODUCT_VIEWED",
          userId: existingCustomer.id,
          sellerId: sellerB.id,
          productId: sonyProductId,
          variantId: sonyVariantId,
        }),
        recordAnalyticsEvent({
          eventType: "SEARCH_PERFORMED",
          query: "iphone 16",
        }),
        recordAnalyticsEvent({
          eventType: "SEARCH_PERFORMED",
          query: "macbook air m3",
        }),
      ]);
    }
  } catch {
    // Non-fatal if ClickHouse is unavailable
  }

  // 10. Neo4j Graph DB: Baseline Collaborative-Filtering Graph Edges
  await ensureNeo4jSchema();
  const s24ProductId = productIdsBySlug.get("samsung-galaxy-s24-5g");
  const sonyProductId = productIdsBySlug.get("sony-wh-1000xm5");
  const mbaProductId = productIdsBySlug.get("apple-macbook-air-m3");
  const coPurchaseIds = [iphoneProductId, sonyProductId, mbaProductId, s24ProductId].filter(
    (id): id is string => Boolean(id)
  );
  if (coPurchaseIds.length > 0) {
    await recordPurchaseGraph(
      existingCustomer.id,
      "00000000-0000-0000-0000-000000000001",
      coPurchaseIds
    );
  }

  console.info("[db:seed] All polyglot engines seeded successfully.");
  await closeAllClients();
}

main().catch(async (err) => {
  console.error("[db:seed] Seed failed:", err);
  await closeAllClients();
  process.exit(1);
});
