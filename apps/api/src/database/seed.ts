import 'reflect-metadata';
import * as fs from 'fs';
import * as path from 'path';
import { DataSource } from 'typeorm';
import * as bcrypt from 'bcryptjs';
import * as entities from './entities';
import { Category, Subcategory, User, UserRole } from './entities';
import { CORE_CATEGORIES } from '../modules/categories/category-schemas';

/**
 * Initializes required structural data in PostgreSQL:
 * 1. The 8 core product categories and their dynamic attribute schemas.
 * 2. An initial Admin account only if SEED_ADMIN_EMAIL and SEED_ADMIN_PASSWORD are provided.
 * Contains zero dummy products, reviews, or orders.
 */
async function runSeed() {
  const envPath = path.resolve(process.cwd(), '.env');
  if (fs.existsSync(envPath)) {
    for (const line of fs.readFileSync(envPath, 'utf8').split(/\r?\n/)) {
      const m = line.match(/^\s*([^#=]+?)\s*=\s*(.*)\s*$/);
      if (m && !process.env[m[1]]) {
        process.env[m[1]] = m[2];
      }
    }
  }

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
          url: process.env.DATABASE_URL || 'postgresql://ecom_user:ecom_password@localhost:5432/ecom_db',
          ssl,
          entities: Object.values(entities).filter((e) => typeof e === 'function'),
          synchronize: true,
        },
  );

  await dataSource.initialize();
  console.log('Connected to PostgreSQL for schema/category initialization...');

  const categoryRepo = dataSource.getRepository(Category);
  const subcategoryRepo = dataSource.getRepository(Subcategory);
  for (const def of CORE_CATEGORIES) {
    let cat = await categoryRepo.findOne({ where: { slug: def.slug } });
    if (!cat) {
      cat = categoryRepo.create({
        name: def.name,
        slug: def.slug,
        description: def.description,
        iconName: def.iconName,
        displayOrder: def.displayOrder,
        attributeSchema: def.attributeSchema,
        isActive: true,
      });
    } else {
      cat.attributeSchema = def.attributeSchema;
      cat.description = def.description;
      cat.iconName = def.iconName;
      cat.displayOrder = def.displayOrder;
    }
    const savedCat = await categoryRepo.save(cat);

    for (const subDef of def.subcategories) {
      let sub = await subcategoryRepo.findOne({ where: { slug: subDef.slug } });
      if (!sub) {
        sub = subcategoryRepo.create({
          categoryId: savedCat.id,
          name: subDef.name,
          slug: subDef.slug,
          description: subDef.description,
          displayOrder: subDef.displayOrder,
          attributeSchema: subDef.attributeSchema,
          isActive: true,
        });
      } else {
        sub.categoryId = savedCat.id;
        sub.name = subDef.name;
        sub.description = subDef.description;
        sub.displayOrder = subDef.displayOrder;
        sub.attributeSchema = subDef.attributeSchema;
      }
      await subcategoryRepo.save(sub);
    }
  }
  console.log(`Synced ${CORE_CATEGORIES.length} core categories and their subcategories.`);

  const adminEmail = process.env.SEED_ADMIN_EMAIL?.trim().toLowerCase();
  const adminPassword = process.env.SEED_ADMIN_PASSWORD;
  if (adminEmail && adminPassword) {
    const userRepo = dataSource.getRepository(User);
    const existing = await userRepo.findOne({ where: { email: adminEmail } });
    if (!existing) {
      await userRepo.save(
        userRepo.create({
          email: adminEmail,
          passwordHash: await bcrypt.hash(adminPassword, 10),
          fullName: process.env.SEED_ADMIN_NAME || 'Store Administrator',
          role: UserRole.ADMIN,
        }),
      );
      console.log(`Created admin user: ${adminEmail}`);
    }
  }

  await dataSource.destroy();
  console.log('Initialization complete.');
}

runSeed().catch((err) => {
  console.error('Initialization failed:', err);
  process.exit(1);
});
