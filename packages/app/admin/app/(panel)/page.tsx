/**
 * Админка — отдельное приложение и отдельный домен (admin.ayon…).
 * Первым экраном станет «Очередь выдачи» (provisioning_tasks со state = waiting_human); пока её нет — открываем «Клиенты».
 */
import { redirect } from 'next/navigation';

export default function Page() { redirect('/clients'); }
