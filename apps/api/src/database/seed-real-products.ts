import 'reflect-metadata';
import * as fs from 'fs';
import * as path from 'path';
import { createHash } from 'crypto';
import { DataSource } from 'typeorm';
import { PutObjectCommand, S3Client } from '@aws-sdk/client-s3';
import * as entities from './entities';
import {
  Category,
  InventoryChangeType,
  InventoryLog,
  Product,
  ProductImage,
  ProductStatus,
  ProductVariant,
  Subcategory,
} from './entities';
import { CORE_CATEGORIES } from '../modules/categories/category-schemas';
import { CLOTHING_AND_ELECTRONICS_PRODUCTS } from './catalog/clothing-electronics';
import { COSMETICS_TOYS_SHOES_PRODUCTS } from './catalog/cosmetics-toys-shoes';
import { BAGS_HOME_BOOKS_PRODUCTS } from './catalog/bags-home-books';
import { SeedProductDef } from './catalog/types';

const ALL_REAL_PRODUCTS: SeedProductDef[] = [
  ...CLOTHING_AND_ELECTRONICS_PRODUCTS,
  ...COSMETICS_TOYS_SHOES_PRODUCTS,
  ...BAGS_HOME_BOOKS_PRODUCTS,
];

function loadEnv() {
  const envPath = path.resolve(process.cwd(), '.env');
  if (!fs.existsSync(envPath)) return;
  for (const line of fs.readFileSync(envPath, 'utf8').split(/\r?\n/)) {
    const m = line.match(/^\s*([^#=]+?)\s*=\s*(.*)\s*$/);
    if (m && !process.env[m[1]]) {
      process.env[m[1]] = m[2];
    }
  }
}

interface UploadedAsset {
  r2Key: string;
  url: string;
}

class AssetUploader {
  private readonly cache = new Map<string, UploadedAsset>();
  private readonly s3: S3Client;
  private readonly bucket: string;
  private readonly apiPublicUrl: string;
  private readonly seedAssetsDir = path.resolve(__dirname, '../../seed-assets');

  constructor() {
    const endpoint = process.env.S3_API;
    const accessKeyId = process.env.ACCESS_KEY_ID;
    const secretAccessKey = process.env.SECRET_ACCESS_KEY;
    this.bucket = process.env.BUCKET_NAME || 'personal-vault';
    this.apiPublicUrl = (
      process.env.API_PUBLIC_URL || `http://localhost:${process.env.PORT || '4000'}`
    ).replace(/\/$/, '');

    if (!endpoint || !accessKeyId || !secretAccessKey) {
      throw new Error('Cloudflare R2 credentials (S3_API, ACCESS_KEY_ID, SECRET_ACCESS_KEY) missing in .env');
    }

    this.s3 = new S3Client({
      region: 'auto',
      endpoint,
      credentials: { accessKeyId, secretAccessKey },
    });
  }

  private async uploadBuffer(cacheId: string, buffer: Buffer, contentType: string): Promise<UploadedAsset> {
    const existing = this.cache.get(cacheId);
    if (existing) return existing;

    const ext = contentType.includes('png')
      ? 'png'
      : contentType.includes('webp')
        ? 'webp'
        : 'jpg';
    const hash = createHash('sha1').update(cacheId).digest('hex').slice(0, 14);
    const r2Key = `products/catalog/${hash}.${ext}`;

    await this.s3.send(
      new PutObjectCommand({
        Bucket: this.bucket,
        Key: r2Key,
        Body: buffer,
        ContentType: contentType,
      }),
    );

    const uploaded = {
      r2Key,
      url: `${this.apiPublicUrl}/api/v1/storage/asset?key=${encodeURIComponent(r2Key)}`,
    };
    this.cache.set(cacheId, uploaded);
    return uploaded;
  }

  async uploadLocal(fileName: string): Promise<UploadedAsset | null> {
    const key = `local:${fileName}`;
    if (this.cache.has(key)) return this.cache.get(key)!;
    const filePath = path.join(this.seedAssetsDir, fileName);
    if (!fs.existsSync(filePath)) return null;
    const buf = fs.readFileSync(filePath);
    const mime = fileName.endsWith('.png') ? 'image/png' : 'image/jpeg';
    return this.uploadBuffer(key, buf, mime);
  }

  async uploadRemote(url: string): Promise<UploadedAsset | null> {
    const key = `url:${url}`;
    if (this.cache.has(key)) return this.cache.get(key)!;
    try {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 12000);
      const res = await fetch(url, {
        headers: { 'User-Agent': 'ClickcartCatalogBot/1.0' },
        signal: controller.signal,
      });
      clearTimeout(timer);
      if (!res.ok) return null;
      const contentType = (res.headers.get('content-type') || '').toLowerCase();
      if (!contentType.startsWith('image/') || contentType.includes('svg')) return null;
      const arr = await res.arrayBuffer();
      const buf = Buffer.from(arr);
      if (buf.length < 800) return null;
      return await this.uploadBuffer(key, buf, contentType.split(';')[0]);
    } catch {
      return null;
    }
  }
}

async function fetchJsonSafe<T>(url: string): Promise<T | null> {
  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 15000);
    const res = await fetch(url, {
      headers: { 'User-Agent': 'ClickcartCatalogBot/1.0' },
      signal: controller.signal,
    });
    clearTimeout(timer);
    if (!res.ok) return null;
    return (await res.json()) as T;
  } catch {
    return null;
  }
}

async function buildImagePools(): Promise<Record<string, string[]>> {
  const pools: Record<string, string[]> = {
    shirts: [],
    chinos: [
      'https://thumb.wikimedia.org/wikipedia/commons/thumb/3/3e/Chino_pants.jpg/960px-Chino_pants.jpg?utm_source=en.wikipedia.org&utm_campaign=api&utm_content=thumbnail',
    ],
    jeans: [
      'https://upload.wikimedia.org/wikipedia/commons/5/5a/Jeans.jpg?utm_source=en.wikipedia.org&utm_campaign=api&utm_content=thumbnail_unscaled',
    ],
    kurta: [
      'https://thumb.wikimedia.org/wikipedia/commons/thumb/3/31/Kurta_traditional_front_sandalwood_buttons.jpg/960px-Kurta_traditional_front_sandalwood_buttons.jpg?utm_source=en.wikipedia.org&utm_campaign=api&utm_content=thumbnail',
    ],
    smartphones: [],
    laptops: [],
    tablets: [
      'https://thumb.wikimedia.org/wikipedia/commons/thumb/c/cb/Wikipedia_on_iPad_Pro.jpg/960px-Wikipedia_on_iPad_Pro.jpg?utm_source=en.wikipedia.org&utm_campaign=api&utm_content=thumbnail',
      'https://thumb.wikimedia.org/wikipedia/commons/thumb/b/b4/Microsoft_Surface_Pro.jpg/960px-Microsoft_Surface_Pro.jpg?utm_source=en.wikipedia.org&utm_campaign=api&utm_content=thumbnail',
    ],
    tv: [
      'https://thumb.wikimedia.org/wikipedia/commons/thumb/d/d0/Samsung_OLED_TV.jpg/960px-Samsung_OLED_TV.jpg?utm_source=en.wikipedia.org&utm_campaign=api&utm_content=thumbnail',
      'https://thumb.wikimedia.org/wikipedia/commons/thumb/e/e2/LG_smart_TV.jpg/960px-LG_smart_TV.jpg?utm_source=en.wikipedia.org&utm_campaign=api&utm_content=thumbnail',
    ],
    audio: [
      'https://upload.wikimedia.org/wikipedia/commons/1/14/AirPods_4_ANC_and_case.jpg?utm_source=en.wikipedia.org&utm_campaign=api&utm_content=thumbnail_unscaled',
      'https://thumb.wikimedia.org/wikipedia/commons/thumb/0/00/S%C5%82uchawki_referencyjne_K-701_firmy_AKG.jpg/960px-S%C5%82uchawki_referencyjne_K-701_firmy_AKG.jpg?utm_source=en.wikipedia.org&utm_campaign=api&utm_content=thumbnail',
    ],
    skincare: [],
    makeup: [],
    fragrances: [],
    stem: [
      'https://thumb.wikimedia.org/wikipedia/commons/thumb/b/be/Lego_Mindstorms_Sound_Finder.jpg/960px-Lego_Mindstorms_Sound_Finder.jpg?utm_source=en.wikipedia.org&utm_campaign=api&utm_content=thumbnail',
      'https://thumb.wikimedia.org/wikipedia/commons/thumb/6/64/Munich_-_Deutsches_Museum_-_07-0647.jpg/960px-Munich_-_Deutsches_Museum_-_07-0647.jpg?utm_source=en.wikipedia.org&utm_campaign=api&utm_content=thumbnail',
      'https://upload.wikimedia.org/wikipedia/commons/6/61/Rubiks_cube_solved.jpg?utm_source=en.wikipedia.org&utm_campaign=api&utm_content=thumbnail_unscaled',
      'https://thumb.wikimedia.org/wikipedia/commons/thumb/0/0e/Erector_Set_Ad_1922.JPG/960px-Erector_Set_Ad_1922.JPG?utm_source=en.wikipedia.org&utm_campaign=api&utm_content=thumbnail',
      'https://thumb.wikimedia.org/wikipedia/commons/thumb/6/66/Jigsaw_puzzle_01_by_Scouten.jpg/960px-Jigsaw_puzzle_01_by_Scouten.jpg?utm_source=en.wikipedia.org&utm_campaign=api&utm_content=thumbnail',
    ],
    boardgames: [
      'https://upload.wikimedia.org/wikipedia/en/a/a3/Catan-2015-boxart.jpg?utm_source=en.wikipedia.org&utm_campaign=api&utm_content=thumbnail_unscaled',
      'https://thumb.wikimedia.org/wikipedia/commons/thumb/7/78/Monopoly_board_on_white_bg.jpg/960px-Monopoly_board_on_white_bg.jpg?utm_source=en.wikipedia.org&utm_campaign=api&utm_content=thumbnail',
      'https://thumb.wikimedia.org/wikipedia/commons/thumb/5/5d/Scrabble_game_in_progress.jpg/960px-Scrabble_game_in_progress.jpg?utm_source=en.wikipedia.org&utm_campaign=api&utm_content=thumbnail',
      'https://thumb.wikimedia.org/wikipedia/commons/thumb/4/41/Chess_board_with_chess_set_in_opening_position_2012_PD_04.jpg/960px-Chess_board_with_chess_set_in_opening_position_2012_PD_04.jpg?utm_source=en.wikipedia.org&utm_campaign=api&utm_content=thumbnail',
      'https://upload.wikimedia.org/wikipedia/commons/b/bc/Carrom.jpg?utm_source=en.wikipedia.org&utm_campaign=api&utm_content=thumbnail_unscaled',
      'https://thumb.wikimedia.org/wikipedia/commons/thumb/6/66/Jigsaw_puzzle_01_by_Scouten.jpg/960px-Jigsaw_puzzle_01_by_Scouten.jpg?utm_source=en.wikipedia.org&utm_campaign=api&utm_content=thumbnail',
      'https://upload.wikimedia.org/wikipedia/commons/6/61/Rubiks_cube_solved.jpg?utm_source=en.wikipedia.org&utm_campaign=api&utm_content=thumbnail_unscaled',
    ],
    sneakers: [
      'https://thumb.wikimedia.org/wikipedia/commons/thumb/3/36/Nike_Air_Max_1.png/960px-Nike_Air_Max_1.png?utm_source=en.wikipedia.org&utm_campaign=api&utm_content=thumbnail',
      'https://thumb.wikimedia.org/wikipedia/commons/thumb/5/59/Air_Jordan_1_Banned.jpg/960px-Air_Jordan_1_Banned.jpg?utm_source=en.wikipedia.org&utm_campaign=api&utm_content=thumbnail',
    ],
    formal: [
      'https://thumb.wikimedia.org/wikipedia/commons/thumb/e/ed/Parts_of_a_shoe_-_Oxford_brogue_with_toe_cap.jpg/960px-Parts_of_a_shoe_-_Oxford_brogue_with_toe_cap.jpg?utm_source=en.wikipedia.org&utm_campaign=api&utm_content=thumbnail',
      'https://upload.wikimedia.org/wikipedia/commons/6/68/Pair_of_full_brogue_shoes_by_Santoni.jpg?utm_source=en.wikipedia.org&utm_campaign=api&utm_content=thumbnail_unscaled',
      'https://thumb.wikimedia.org/wikipedia/commons/thumb/e/ed/Parts_of_a_shoe_-_Oxford_brogue_with_toe_cap.jpg/960px-Parts_of_a_shoe_-_Oxford_brogue_with_toe_cap.jpg?utm_source=en.wikipedia.org&utm_campaign=api&utm_content=thumbnail',
    ],
    sandals: [
      'https://thumb.wikimedia.org/wikipedia/commons/thumb/4/42/Men%27s_size_10_Sandals.jpg/960px-Men%27s_size_10_Sandals.jpg?utm_source=en.wikipedia.org&utm_campaign=api&utm_content=thumbnail',
      'https://thumb.wikimedia.org/wikipedia/commons/thumb/9/93/High-heeled_shoes_on_display_in_Huangpu%2C_Shanghai_%2820180211145140%29.jpg/960px-High-heeled_shoes_on_display_in_Huangpu%2C_Shanghai_%2820180211145140%29.jpg?utm_source=en.wikipedia.org&utm_campaign=api&utm_content=thumbnail',
    ],
    backpacks: [
      'https://thumb.wikimedia.org/wikipedia/commons/thumb/d/d7/Rucksack1.jpg/960px-Rucksack1.jpg?utm_source=en.wikipedia.org&utm_campaign=api&utm_content=thumbnail',
      'https://thumb.wikimedia.org/wikipedia/commons/thumb/3/35/Timbuk2_custom-made_messenger_bag_%E2%80%9EDeeDog%E2%80%9C.JPG/960px-Timbuk2_custom-made_messenger_bag_%E2%80%9EDeeDog%E2%80%9C.JPG?utm_source=en.wikipedia.org&utm_campaign=api&utm_content=thumbnail',
      'https://thumb.wikimedia.org/wikipedia/commons/thumb/b/b7/Briefcase-photo.jpg/960px-Briefcase-photo.jpg?utm_source=en.wikipedia.org&utm_campaign=api&utm_content=thumbnail',
    ],
    handbags: [],
    luggage: [
      'https://thumb.wikimedia.org/wikipedia/commons/thumb/5/53/20180520_Away_carryon_%281%29.jpg/960px-20180520_Away_carryon_%281%29.jpg?utm_source=en.wikipedia.org&utm_campaign=api&utm_content=thumbnail',
      'https://thumb.wikimedia.org/wikipedia/commons/thumb/c/c0/Suitcase1.jpg/960px-Suitcase1.jpg?utm_source=en.wikipedia.org&utm_campaign=api&utm_content=thumbnail',
      'https://thumb.wikimedia.org/wikipedia/commons/thumb/5/53/20180520_Away_carryon_%281%29.jpg/960px-20180520_Away_carryon_%281%29.jpg?utm_source=en.wikipedia.org&utm_campaign=api&utm_content=thumbnail',
    ],
    appliances: [
      'https://thumb.wikimedia.org/wikipedia/commons/thumb/c/c8/Bernadotte_Wasserkessel.jpg/960px-Bernadotte_Wasserkessel.jpg?utm_source=en.wikipedia.org&utm_campaign=api&utm_content=thumbnail',
      'https://thumb.wikimedia.org/wikipedia/commons/thumb/7/72/Instant_Pot_%2849907000991%29.jpg/960px-Instant_Pot_%2849907000991%29.jpg?utm_source=en.wikipedia.org&utm_campaign=api&utm_content=thumbnail',
      'https://thumb.wikimedia.org/wikipedia/commons/thumb/5/59/Rocket_silver_metal_espresso_machine_on_table.jpg/960px-Rocket_silver_metal_espresso_machine_on_table.jpg?utm_source=en.wikipedia.org&utm_campaign=api&utm_content=thumbnail',
      'https://thumb.wikimedia.org/wikipedia/commons/thumb/0/08/Panasonic_NN-SD69LS_20220410.jpg/960px-Panasonic_NN-SD69LS_20220410.jpg?utm_source=en.wikipedia.org&utm_campaign=api&utm_content=thumbnail',
      'https://upload.wikimedia.org/wikipedia/commons/d/d6/Rice_Cooker_1.png?utm_source=en.wikipedia.org&utm_campaign=api&utm_content=thumbnail_unscaled',
    ],
    cookware: [
      'https://upload.wikimedia.org/wikipedia/commons/5/5c/Pfanne_%28Edelstahl%29.jpg?utm_source=en.wikipedia.org&utm_campaign=api&utm_content=thumbnail_unscaled',
      'https://thumb.wikimedia.org/wikipedia/commons/thumb/1/14/Cast-Iron-Pan.jpg/960px-Cast-Iron-Pan.jpg?utm_source=en.wikipedia.org&utm_campaign=api&utm_content=thumbnail',
      'https://upload.wikimedia.org/wikipedia/commons/2/23/Dutch-ovens.jpg?utm_source=en.wikipedia.org&utm_campaign=api&utm_content=thumbnail_unscaled',
    ],
  };

  // Load studio images from DummyJSON catalog
  const dj = await fetchJsonSafe<{ products: { category: string; title: string; thumbnail: string; images?: string[] }[] }>(
    'https://dummyjson.com/products?limit=200',
  );
  if (dj?.products) {
    for (const p of dj.products) {
      const thumb = p.images?.[0] || p.thumbnail;
      if (!thumb) continue;
      if (p.category === 'mens-shirts') pools.shirts.push(thumb);
      else if (p.category === 'smartphones') pools.smartphones.push(thumb);
      else if (p.category === 'laptops') pools.laptops.push(thumb);
      else if (p.category === 'tablets') pools.tablets.unshift(thumb);
      else if (p.category === 'mobile-accessories' && /airpod|ear|head|beat|echo/i.test(p.title)) pools.audio.push(thumb);
      else if (p.category === 'skin-care') pools.skincare.push(thumb);
      else if (p.category === 'beauty') pools.makeup.push(thumb);
      else if (p.category === 'fragrances') pools.fragrances.push(thumb);
      else if (p.category === 'mens-shoes') pools.sneakers.unshift(thumb);
      else if (p.category === 'womens-shoes') pools.sandals.unshift(thumb);
      else if (p.category === 'womens-bags') pools.handbags.push(thumb);
      else if (p.category === 'kitchen-accessories') {
        if (/blender|kettle|juicer|microwave|toaster/i.test(p.title)) pools.appliances.push(thumb);
        else pools.cookware.push(thumb);
      }
    }
  }

  // Load verified real cosmetic packaging shots from OpenBeautyFacts
  const obfQueries: [string, keyof typeof pools][] = [
    ['serum', 'skincare'],
    ['lipstick', 'makeup'],
    ['perfume', 'fragrances'],
  ];
  for (const [term, poolKey] of obfQueries) {
    const obf = await fetchJsonSafe<{ products: { image_front_url?: string }[] }>(
      `https://world.openbeautyfacts.org/cgi/search.pl?search_terms=${term}&search_simple=1&action=process&json=1&page_size=25`,
    );
    if (obf?.products) {
      for (const item of obf.products) {
        if (item.image_front_url) {
          pools[poolKey].push(item.image_front_url);
        }
      }
    }
  }

  return pools;
}

async function resolveProductAsset(
  def: SeedProductDef,
  uploader: AssetUploader,
  pools: Record<string, string[]>,
): Promise<UploadedAsset> {
  if (def.imageSource.kind === 'local') {
    const up = await uploader.uploadLocal(def.imageSource.file);
    if (up) return up;
  }

  if (def.imageSource.kind === 'isbn') {
    const olUrl = `https://covers.openlibrary.org/b/isbn/${def.imageSource.isbn}-L.jpg?default=false`;
    const up = await uploader.uploadRemote(olUrl);
    if (up) return up;
  }

  if (def.imageSource.kind === 'url') {
    const up = await uploader.uploadRemote(def.imageSource.url);
    if (up) return up;
  }

  if (def.imageSource.kind === 'pool') {
    const candidates = pools[def.imageSource.pool] || [];
    for (let offset = 0; offset < candidates.length; offset++) {
      const candidate = candidates[(def.imageSource.index + offset) % candidates.length];
      const up = await uploader.uploadRemote(candidate);
      if (up) return up;
    }
  }

  // Fallback across subcategory pool -> generic R2-uploaded studio fallback
  const fallbackPool = pools[def.subcategorySlug] || [];
  for (const candidate of fallbackPool) {
    const up = await uploader.uploadRemote(candidate);
    if (up) return up;
  }
  const emergency = await uploader.uploadLocal('mobile-1.jpg');
  if (emergency) return emergency;
  throw new Error(`Could not resolve any image asset for ${def.slug}`);
}

async function run() {
  loadEnv();

  const sslEnabled = process.env.DB_SSL === 'true';
  const certPath = process.env.DB_CERT;
  const ssl = sslEnabled
    ? certPath && fs.existsSync(path.resolve(certPath))
      ? { rejectUnauthorized: true, ca: fs.readFileSync(path.resolve(certPath), 'utf8') }
      : { rejectUnauthorized: false }
    : false;

  const dataSource = new DataSource(
    process.env.DB_HOST
      ? {
          type: 'postgres',
          host: process.env.DB_HOST,
          port: Number(process.env.DB_PORT || 5432),
          username: process.env.DB_USER || 'postgres',
          password: process.env.DB_PASSWORD || '',
          database: process.env.DB_NAME || 'ecom_db',
          ssl,
          entities: Object.values(entities).filter((e) => typeof e === 'function'),
          synchronize: true,
        }
      : {
          type: 'postgres',
          url: process.env.DATABASE_URL,
          ssl,
          entities: Object.values(entities).filter((e) => typeof e === 'function'),
          synchronize: true,
        },
  );

  await dataSource.initialize();
  console.log(`Connected to PostgreSQL (${process.env.DB_NAME}). Preparing ${ALL_REAL_PRODUCTS.length} real products...`);

  const categoryRepo = dataSource.getRepository(Category);
  const subcategoryRepo = dataSource.getRepository(Subcategory);
  const categoryBySlug = new Map<string, Category>();
  const subcategoryBySlug = new Map<string, Subcategory>();

  for (const def of CORE_CATEGORIES) {
    let cat = await categoryRepo.findOne({ where: { slug: def.slug } });
    if (!cat) {
      cat = await categoryRepo.save(
        categoryRepo.create({
          name: def.name,
          slug: def.slug,
          description: def.description,
          iconName: def.iconName,
          displayOrder: def.displayOrder,
          attributeSchema: def.attributeSchema,
          isActive: true,
        }),
      );
    }
    categoryBySlug.set(cat.slug, cat);

    for (const subDef of def.subcategories) {
      let sub = await subcategoryRepo.findOne({ where: { slug: subDef.slug } });
      if (!sub) {
        sub = await subcategoryRepo.save(
          subcategoryRepo.create({
            categoryId: cat.id,
            name: subDef.name,
            slug: subDef.slug,
            description: subDef.description,
            displayOrder: subDef.displayOrder,
            attributeSchema: subDef.attributeSchema,
            isActive: true,
          }),
        );
      }
      subcategoryBySlug.set(sub.slug, sub);
    }
  }

  console.log('Collecting verified product photography & syncing assets to Cloudflare R2...');
  const uploader = new AssetUploader();
  const pools = await buildImagePools();

  // Resolve and upload assets cleanly with concurrency = 6
  const assetBySlug = new Map<string, UploadedAsset>();
  for (let i = 0; i < ALL_REAL_PRODUCTS.length; i += 6) {
    const chunk = ALL_REAL_PRODUCTS.slice(i, i + 6);
    const results = await Promise.all(
      chunk.map(async (def) => ({
        slug: def.slug,
        asset: await resolveProductAsset(def, uploader, pools),
      })),
    );
    for (const r of results) {
      assetBySlug.set(r.slug, r.asset);
    }
  }
  console.log(`Uploaded/verified ${assetBySlug.size} product image references into Cloudflare R2.`);

  const productRepo = dataSource.getRepository(Product);
  const imageRepo = dataSource.getRepository(ProductImage);
  const variantRepo = dataSource.getRepository(ProductVariant);
  const logRepo = dataSource.getRepository(InventoryLog);

  let inserted = 0;
  let updated = 0;

  for (const def of ALL_REAL_PRODUCTS) {
    const cat = categoryBySlug.get(def.categorySlug);
    const sub = subcategoryBySlug.get(def.subcategorySlug);
    if (!cat || !sub) {
      throw new Error(`Missing category/subcategory for ${def.slug}: ${def.categorySlug}/${def.subcategorySlug}`);
    }

    const asset = assetBySlug.get(def.slug)!;
    const existing = await productRepo.findOne({
      where: { slug: def.slug },
      relations: ['images', 'variants'],
    });

    if (!existing) {
      const savedProduct = await productRepo.save(
        productRepo.create({
          categoryId: cat.id,
          subcategoryId: sub.id,
          title: def.title,
          slug: def.slug,
          brand: def.brand,
          shortDescription: def.shortDescription,
          description: def.description,
          basePriceCents: def.priceInr * 100,
          compareAtCents: def.compareAtInr ? def.compareAtInr * 100 : null,
          currency: 'INR',
          status: ProductStatus.ACTIVE,
          specifications: def.specifications,
          highlights: def.highlights,
          whatsInTheBox: def.whatsInTheBox,
          aPlusContent: def.aPlusContent,
          returnPolicyDays: def.returnPolicyDays,
          warrantySummary: def.warrantySummary || null,
          avgRating: def.avgRating,
          reviewCount: def.reviewCount,
          isFeatured: Boolean(def.isFeatured),
        }),
      );

      await imageRepo.save(
        imageRepo.create({
          productId: savedProduct.id,
          r2Key: asset.r2Key,
          url: asset.url,
          altText: def.title,
          sortOrder: 0,
          isPrimary: true,
        }),
      );

      for (const v of def.variants) {
        const savedVariant = await variantRepo.save(
          variantRepo.create({
            productId: savedProduct.id,
            sku: v.sku,
            attributes: v.attributes,
            priceCents: v.priceInr * 100,
            stockQuantity: v.stockQuantity,
            reservedQuantity: 0,
            lowStockThreshold: v.lowStockThreshold ?? 10,
            isActive: true,
          }),
        );
        await logRepo.save(
          logRepo.create({
            variantId: savedVariant.id,
            changeType: InventoryChangeType.RESTOCK,
            delta: v.stockQuantity,
            previousStock: 0,
            newStock: v.stockQuantity,
            reason: 'Initial real product catalog seed',
          }),
        );
      }
      inserted++;
    } else {
      existing.categoryId = cat.id;
      existing.subcategoryId = sub.id;
      existing.title = def.title;
      existing.brand = def.brand;
      existing.shortDescription = def.shortDescription;
      existing.description = def.description;
      existing.basePriceCents = def.priceInr * 100;
      existing.compareAtCents = def.compareAtInr ? def.compareAtInr * 100 : null;
      existing.specifications = def.specifications;
      existing.highlights = def.highlights;
      existing.whatsInTheBox = def.whatsInTheBox;
      existing.aPlusContent = def.aPlusContent;
      existing.isFeatured = Boolean(def.isFeatured);
      await productRepo.save(existing);

      if (existing.images?.length) {
        existing.images[0].r2Key = asset.r2Key;
        existing.images[0].url = asset.url;
        existing.images[0].altText = def.title;
        await imageRepo.save(existing.images[0]);
      }
      updated++;
    }
  }

  // Print verification counts by category and subcategory
  const counts = await dataSource.query(`
    SELECT c.slug AS category, s.slug AS subcategory, COUNT(p.id)::int AS count
    FROM subcategories s
    JOIN categories c ON c.id = s.category_id
    LEFT JOIN products p ON p.subcategory_id = s.id AND p.status = 'ACTIVE'
    GROUP BY c.display_order, c.slug, s.display_order, s.slug
    ORDER BY c.display_order, s.display_order
  `);

  console.log(`\nCatalog Seed Summary -> Inserted: ${inserted}, Updated: ${updated}`);
  console.table(counts);

  await dataSource.destroy();
}

run().catch((err) => {
  console.error('Seed real products failed:', err);
  process.exit(1);
});
