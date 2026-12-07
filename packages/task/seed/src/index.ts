/** Начальные данные: регионы, скидки за срок и первый администратор. Повторный запуск безопасен. */
import { eq } from 'drizzle-orm';
import { createDb, regions, periodDiscounts, users } from '@ayon/db';
import { UsersRepository } from '@ayon/repository';
import { FieldCrypto, keysFromEnv } from '@ayon/lib-field-crypto';

async function seedAdmin(db: ReturnType<typeof createDb>) {
  const email = process.env.SEED_ADMIN_EMAIL?.trim().toLowerCase();
  const password = process.env.SEED_ADMIN_PASSWORD;
  if (!email || !password) { console.log('SEED_ADMIN_EMAIL/SEED_ADMIN_PASSWORD не заданы — администратор не создаётся'); return; }
  const [exists] = await db.select({ id: users.id }).from(users).where(eq(users.email, email)).limit(1);
  if (exists) { console.log(`Администратор ${email} уже есть`); return; }
  // Временный пароль: при первом входе администратор задаёт свой и подключает аутентификатор.
  await new UsersRepository(db, new FieldCrypto(keysFromEnv())).createStaff({ fullName: 'Администратор', email, role: 'admin', tempPassword: password, actorId: null });
  console.log(`Создан администратор ${email}`);
}

async function main() {
  const db = createDb(process.env.DATABASE_URL!);
  await db.insert(regions).values([
    { id: 'dyu', name: 'Душанбе', lat: '38.56', lon: '68.78', status: 'live', sortOrder: 1 },
    { id: 'khj', name: 'Худжанд', lat: '40.28', lon: '69.62', status: 'build', sortOrder: 2 },
    { id: 'bkh', name: 'Бохтар', lat: '37.84', lon: '68.78', status: 'plan', sortOrder: 3 },
    { id: 'kul', name: 'Кулоб', lat: '37.91', lon: '69.78', status: 'plan', sortOrder: 4 },
    { id: 'khr', name: 'Хорог (Памир)', lat: '37.49', lon: '71.55', status: 'plan', sortOrder: 5 },
  ]).onConflictDoNothing();
  await db.insert(periodDiscounts).values([{ months: 1, percent: 0 }, { months: 3, percent: 5 }, { months: 6, percent: 10 }, { months: 12, percent: 15 }]).onConflictDoNothing();
  await seedAdmin(db);
  process.exit(0);
}
main().catch((e) => { console.error(e); process.exit(1); });
