/** Начальные данные: регионы, скидки за срок, каталог и первый администратор. Повторный запуск безопасен. */
import { eq } from 'drizzle-orm';
import { createDb, regions, periodDiscounts, users, osTemplates, addons, plans, planRegions, planOsTemplates } from '@ayon/db';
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

/**
 * Каталог для разработки и staging (change add-catalog-admin). Цены — примерные, настоящие задаёт администратор
 * в «Тарифы и цены». Связи с регионами и ОС создаются только для новых тарифов: существующие не трогаем.
 */
async function seedCatalog(db: ReturnType<typeof createDb>) {
  await db.insert(osTemplates).values([
    { id: 'ubuntu-24.04', name: 'Ubuntu 24.04 LTS', group: 'os' },
    { id: 'debian-12', name: 'Debian 12', group: 'os' },
    { id: 'almalinux-9', name: 'AlmaLinux 9', group: 'os' },
    { id: 'windows-2022', name: 'Windows Server 2022', group: 'os' },
  ]).onConflictDoNothing();
  await db.insert(addons).values([
    { code: 'backup', name: 'Резервные копии', priceMonthly: 3000 },
    { code: 'extra-ip', name: 'Дополнительный IPv4', priceMonthly: 2500 },
  ]).onConflictDoNothing();
  const created = await db.insert(plans).values([
    { kind: 'vps', code: 'vps-start', name: 'Старт', specs: { cpu: 1, ramGb: 2, diskGb: 40 }, priceMonthly: 9900 },
    { kind: 'vps', code: 'vps-biz', name: 'Бизнес', specs: { cpu: 2, ramGb: 4, diskGb: 80 }, priceMonthly: 18900 },
    { kind: 'vps', code: 'vps-pro', name: 'Про', specs: { cpu: 4, ramGb: 8, diskGb: 160 }, priceMonthly: 34900 },
    { kind: 'domain', code: 'domain-tj', name: '.tj', specs: { tld: '.tj', renewPrice: 15000 }, priceMonthly: 15000 },
  ]).onConflictDoNothing().returning();
  const servers = created.filter((p) => p.kind !== 'domain');
  if (servers.length) {
    await db.insert(planRegions).values(servers.map((p) => ({ planId: p.id, regionId: 'dyu' })));
    const os = (await db.select().from(osTemplates)).filter((o) => o.group === 'os' && o.isActive);
    await db.insert(planOsTemplates).values(servers.flatMap((p) => os.map((o) => ({ planId: p.id, osTemplateId: o.id })))).onConflictDoNothing();
  }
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
  await seedCatalog(db);
  await seedAdmin(db);
  process.exit(0);
}
main().catch((e) => { console.error(e); process.exit(1); });
