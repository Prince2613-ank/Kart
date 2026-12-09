import { MongoClient, type Collection, type Db } from "mongodb";
import { env } from "../config/env.js";

export interface CategoryDoc {
  _id: string;
  name: string;
  slug: string;
  parentId: string | null;
  imageUrl: string | null;
  displayOrder: number;
}

export interface ProductDoc {
  _id: string;
  categoryId: string;
  brand: string;
  title: string;
  slug: string;
  description: string;
  highlights: string[];
  specs: Record<string, Record<string, string>>;
  ratingAvg: string;
  ratingCount: number;
  isAssured: boolean;
  createdAt: Date;
  updatedAt: Date;
}

export interface ProductVariantDoc {
  _id: string;
  productId: string;
  sellerId: string;
  sku: string;
  title: string;
  slug: string;
  attributes: Record<string, string>;
  mrpPaise: number;
  sellingPricePaise: number;
  images: string[];
  isActive: boolean;
  createdAt: Date;
}

export interface ReviewDoc {
  _id: string;
  productId: string;
  userId: string;
  rating: number;
  title: string;
  comment: string;
  isVerifiedPurchase: boolean;
  helpfulCount: number;
  createdAt: Date;
}

export interface ProductQuestionDoc {
  _id: string;
  productId: string;
  userId: string;
  question: string;
  answer: string | null;
  answeredByName: string | null;
  helpfulCount: number;
  createdAt: Date;
  answeredAt: Date | null;
}

export interface WishlistDoc {
  _id: string;
  userId: string;
  variantId: string;
  createdAt: Date;
}

export interface CouponDoc {
  _id: string;
  code: string;
  title: string;
  description: string;
  discountType: string;
  discountValue: number;
  maxDiscountPaise: number;
  minOrderPaise: number;
  isActive: boolean;
  createdAt: Date;
}

export interface PageWidgetDoc {
  _id: string;
  pageSlug: string;
  position: number;
  widgetType: "HERO_CAROUSEL" | "CATEGORY_STRIP" | "DEALS_ROW" | "GRID_4X4" | "BANK_OFFER_STRIP";
  title: string;
  config: Record<string, unknown>;
  isActive: boolean;
  startsAt: Date | null;
  endsAt: Date | null;
}

export const mongoClient = new MongoClient(env.MONGODB_URI, {
  serverSelectionTimeoutMS: 3000,
  maxPoolSize: 20,
});

let connectedDb: Db | null = null;
let connecting: Promise<Db> | null = null;

export async function getMongoDb(): Promise<Db> {
  if (connectedDb) return connectedDb;
  if (connecting) return connecting;

  connecting = (async () => {
    await mongoClient.connect();
    connectedDb = mongoClient.db("kart_catalog");
    return connectedDb;
  })();

  try {
    return await connecting;
  } finally {
    connecting = null;
  }
}

export async function getMongoCollections(): Promise<{
  categories: Collection<CategoryDoc>;
  products: Collection<ProductDoc>;
  productVariants: Collection<ProductVariantDoc>;
  reviews: Collection<ReviewDoc>;
  productQuestions: Collection<ProductQuestionDoc>;
  wishlists: Collection<WishlistDoc>;
  coupons: Collection<CouponDoc>;
  pageWidgets: Collection<PageWidgetDoc>;
}> {
  const db = await getMongoDb();
  return {
    categories: db.collection<CategoryDoc>("categories"),
    products: db.collection<ProductDoc>("products"),
    productVariants: db.collection<ProductVariantDoc>("product_variants"),
    reviews: db.collection<ReviewDoc>("reviews"),
    productQuestions: db.collection<ProductQuestionDoc>("product_questions"),
    wishlists: db.collection<WishlistDoc>("wishlists"),
    coupons: db.collection<CouponDoc>("coupons"),
    pageWidgets: db.collection<PageWidgetDoc>("page_widgets"),
  };
}

export async function ensureMongoIndexes(): Promise<void> {
  const cols = await getMongoCollections();
  await Promise.all([
    cols.categories.createIndex({ slug: 1 }, { unique: true }),
    cols.products.createIndex({ slug: 1 }, { unique: true }),
    cols.products.createIndex({ categoryId: 1 }),
    cols.productVariants.createIndex({ slug: 1 }, { unique: true }),
    cols.productVariants.createIndex({ sku: 1 }, { unique: true }),
    cols.productVariants.createIndex({ productId: 1 }),
    cols.productVariants.createIndex({ sellerId: 1 }),
    cols.reviews.createIndex({ productId: 1, createdAt: -1 }),
    cols.productQuestions.createIndex({ productId: 1, createdAt: -1 }),
    cols.wishlists.createIndex({ userId: 1, variantId: 1 }, { unique: true }),
    cols.coupons.createIndex({ code: 1 }, { unique: true }),
    cols.pageWidgets.createIndex({ pageSlug: 1, position: 1 }),
  ]);
}
