/** Начальные данные: регионы и скидки за срок. Повторный запуск безопасен. */
import { createDb, regions, periodDiscounts } from '@ayon/db';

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
  process.exit(0);
}
main();
