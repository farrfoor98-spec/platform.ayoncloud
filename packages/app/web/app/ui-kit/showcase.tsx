'use client';
import { useState, type ReactNode } from 'react';
import { at } from '@ayon/dictionary';
import type { Locale } from '@ayon/types';
import {
  AccountSwitcher, AppShell, Badge, Breadcrumbs, Button, Callout, Checkbox, CodeLine, DataRow, Dialog, DocumentField, EmptyState,
  Field, Input, LocaleProvider, Logo, Menu, MenuHeader, MenuItem, MenuSeparator, Meter, Money, OrderProgress, PageBody, PageHeader, Panel, RadioCardGroup, RegionMap,
  Section, SecretField, SegmentedControl, Select, StatusPill, Switch, Table, Tabs, Td, Textarea, Th, ThemeSwitch, Tooltip, Tr,
  WizardFooter, buttonClasses, type MapRegion,
} from '@ayon/ui';
import logo from '../_assets/ayon-cloud.png';
import { LogoutIcon } from '../_lib/icons';

const REGIONS: MapRegion[] = [
  { id: 'dyu', name: 'Душанбе', lat: 38.56, lon: 68.78, status: 'live' },
  { id: 'khj', name: 'Худжанд', lat: 40.28, lon: 69.62, status: 'build' },
  { id: 'bkh', name: 'Бохтар', lat: 37.84, lon: 68.78, status: 'plan', labelSide: 'left' },
  { id: 'kul', name: 'Кулоб', lat: 37.91, lon: 69.78, status: 'plan' },
  { id: 'khr', name: 'Хорог (Памир)', lat: 37.49, lon: 71.55, status: 'plan' },
];

const SWATCHES: [string, string][] = [
  ['subtle', 'Подложка секций'], ['line', 'Разделители'], ['field', 'Рамки полей'],
  ['ink', 'Текст'], ['body', 'Подписи'], ['muted', 'Второстепенный'], ['brand', 'Синий'], ['brand-fill', 'Заливка кнопок'], ['brand-fill-hover', 'Заливка под курсором'], ['brand-soft', 'Выбранное'],
  ['sky', 'Голубой'], ['avatar', 'Кружок аккаунта'], ['apricot', 'Предупреждение'], ['navy', 'Код и подсказки'],
];

function Demo({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div className="flex flex-col gap-3">
      <h3 className="text-sm font-medium text-muted">{title}</h3>
      <div className="flex flex-wrap items-center gap-3">{children}</div>
    </div>
  );
}

export function Showcase() {
  const [locale, setLocale] = useState<Locale>('ru');
  const [plan, setPlan] = useState('vps-2');
  const [period, setPeriod] = useState('3');
  const [step, setStep] = useState(2);
  const [backups, setBackups] = useState(true);

  return (
    <LocaleProvider locale={locale}>
      <AppShell
        brand={<Logo src={logo.src} label="AYON cloud" />}
        footer={<ThemeSwitch label={at('darkTheme', locale)} />}
        account={
          <Menu label="Аккаунты" side="top" trigger={<AccountSwitcher name="ITFORCE" subtitle="Компания · 3 сотрудника" initial="I" />}>
            <MenuHeader title="Алишер Рахимов" subtitle="alisher@pamir-trade.tj" />
            <MenuItem selected onSelect={() => undefined}>ITFORCE <Badge tone="ok">Проверен</Badge></MenuItem>
            <MenuItem onSelect={() => undefined}>ООО «Памир Трейд» <Badge tone="work">На проверке</Badge></MenuItem>
            <MenuSeparator />
            <MenuItem onSelect={() => undefined}>Добавить компанию</MenuItem>
            <MenuSeparator />
            <MenuItem tone="danger" icon={<LogoutIcon />} onSelect={() => undefined}>Выйти</MenuItem>
          </Menu>
        }
        groups={[
          { title: 'Кабинет', items: [{ href: '#', label: 'Обзор' }, { href: '#', label: 'Серверы', badge: '2' }, { href: '#', label: 'Домены' }] },
          { title: 'Разработка', items: [{ href: '/ui-kit', label: 'UI-кит', active: true, children: [{ href: '#tokens', label: 'Токены' }, { href: '#controls', label: 'Элементы' }, { href: '#patterns', label: 'Шаблоны' }] }] },
        ]}
      >
        <PageBody
          footer={
            <WizardFooter step={step} total={4} onBack={() => setStep((s) => Math.max(1, s - 1))} onNext={() => setStep((s) => Math.min(4, s + 1))}
              aside={<span className="text-sm text-muted">Итого <Money dirams={62415} locale={locale} className="font-semibold text-ink" /></span>} />
          }
        >
          <Breadcrumbs locale={locale} items={[{ label: 'Разработка', href: '#' }, { label: 'UI-кит' }]} />
          <PageHeader
            title="UI-кит AYON cloud"
            subtitle="Токены, элементы и шаблоны, из которых собраны кабинет и админка."
            actions={<SegmentedControl label="Язык" value={locale} onValueChange={(v) => setLocale(v as Locale)} items={[{ value: 'ru', label: 'Русский' }, { value: 'tg', label: 'Тоҷикӣ' }, { value: 'en', label: 'English' }]} />}
          />

          <Section title="Токены" description="Экраны используют имена токенов, а не значения цветов." className="scroll-mt-6" >
            <Panel id="tokens">
              <div className="grid gap-3 [grid-template-columns:repeat(auto-fill,minmax(170px,1fr))]">
                {SWATCHES.map(([k, name]) => (
                  <div key={k} className="flex items-center gap-3">
                    <span className="size-9 shrink-0 rounded-md border border-line" style={{ background: `var(--color-${k})` }} />
                    <span className="flex flex-col"><span className="text-base text-ink">{name}</span><code className="text-xs text-muted">{k}</code></span>
                  </div>
                ))}
              </div>
              <div className="flex flex-col gap-1 border-t border-line pt-4">
                <span className="text-3xl font-semibold tracking-tight">Серверы в Душанбе</span>
                <span className="text-xl font-semibold">Сервер барои кор · Ҳолати хидмат</span>
                <span className="text-md text-body">Golos Text поддерживает таджикские ҳ ӯ ӣ қ ҷ ғ без подмены шрифта.</span>
              </div>
            </Panel>
          </Section>

          <Section title="Элементы управления">
            <Panel id="controls" className="gap-6">
              <Demo title="Логотип">
                <Logo src={logo.src} label="AYON cloud" size="lg" />
                <Logo src={logo.src} label="AYON cloud" badge="Админ" />
              </Demo>
              <Demo title="Кнопки">
                <Button>Оплатить</Button>
                <Button variant="secondary">Скачать счёт</Button>
                <Button variant="ghost">Отмена</Button>
                <Button variant="danger">Удалить</Button>
                <Button loading>Сохранение</Button>
                <Button disabled>Недоступно</Button>
                <Button size="lg">Войти</Button>
                <a href="#" className={buttonClasses({ variant: 'secondary', size: 'sm' })}>Ссылка-кнопка</a>
              </Demo>
              <div className="grid gap-4 [grid-template-columns:repeat(auto-fit,minmax(min(260px,100%),1fr))]">
                <Field label="Имя сервера" hint="Латиница, цифры и дефис"><Input placeholder="web-01" /></Field>
                <Field label="Телефон" error="Номер должен начинаться с +992"><Input defaultValue="93 123 45 67" /></Field>
                <Field label="Операционная система"><Select defaultValue="ubuntu"><option value="ubuntu">Ubuntu 24.04</option><option value="debian">Debian 12</option></Select></Field>
                <Field label="Комментарий для инженера"><Textarea placeholder="Например: нужен открытый порт 8443" /></Field>
              </div>
              <div className="flex flex-wrap gap-x-8">
                <Checkbox label="Согласен с условиями договора" defaultChecked />
                <Switch label="Ежедневные резервные копии" checked={backups} onCheckedChange={setBackups} className="min-w-72" />
              </div>
              <div className="grid gap-4 [grid-template-columns:repeat(auto-fit,minmax(min(260px,100%),1fr))]">
                <DocumentField label="Паспорт: лицевая сторона" hint="JPG или PNG, до 10 МБ" accept="image/jpeg,image/png" onPick={() => undefined} />
                <DocumentField label="Документ загружается" fileName="passport.jpg" uploading accept="image/jpeg,image/png" onPick={() => undefined} />
                <DocumentField label="Документ загружен" fileName="passport-litsevaya-storona-2026.jpg" onOpen={() => undefined} accept="image/jpeg,image/png" onPick={() => undefined} />
                <DocumentField label="Документ не подошёл" error="Файл больше 10 МБ" accept="image/jpeg,image/png" onPick={() => undefined} />
              </div>
              <Demo title="Статусы услуг">
                {(['pending', 'provisioning', 'active', 'suspended', 'failed', 'terminated'] as const).map((s) => <StatusPill key={s} kind="service" status={s} locale={locale} />)}
              </Demo>
              <Demo title="Статусы регионов">
                {(['live', 'build', 'plan'] as const).map((s) => <StatusPill key={s} kind="region" status={s} locale={locale} />)}
                <Badge tone="warn">Счёт не оплачен</Badge>
              </Demo>
              <Demo title="Статусы тарифов">
                {(['on_sale', 'on_request', 'withdrawn'] as const).map((s) => <StatusPill key={s} kind="plan" status={s} locale={locale} />)}
              </Demo>
              <Demo title="Деньги">
                <Money dirams={62415} locale={locale} size="xl" />
                <Money dirams={1428000} locale={locale} size="lg" />
                <Money dirams={-2800} locale={locale} className="font-semibold text-bad-ink" />
              </Demo>
              <Demo title="Окна, меню и подсказки">
                <Dialog trigger={<Button variant="secondary">Перезагрузить сервер</Button>} title="Перезагрузить web-01?"
                  description="Сервер будет недоступен около минуты. Несохранённые данные в памяти пропадут."
                  footer={<><Button variant="secondary">Отмена</Button><Button>Перезагрузить</Button></>} />
                <Menu label="Действия" trigger={<Button variant="secondary">Ещё</Button>}>
                  <MenuItem onSelect={() => undefined}>Переименовать</MenuItem>
                  <MenuItem tone="danger" onSelect={() => undefined}>Удалить</MenuItem>
                </Menu>
                <Tooltip content="Цена включает НДС"><Button variant="ghost">Почему такая цена?</Button></Tooltip>
              </Demo>
            </Panel>
          </Section>

          <Section title="Выбор" description="Тариф, срок и вкладки — с клавиатуры стрелками.">
            <Panel>
              <RadioCardGroup label="Тариф" value={plan} onValueChange={setPlan} items={[
                { value: 'vps-1', label: 'VPS-1', description: '1 vCPU · 2 ГБ · 40 ГБ NVMe', aside: <Money dirams={9500} locale={locale} /> },
                { value: 'vps-2', label: 'VPS-2', description: '2 vCPU · 4 ГБ · 80 ГБ NVMe', aside: <Money dirams={18900} locale={locale} /> },
                { value: 'vps-4', label: 'VPS-4', description: '4 vCPU · 8 ГБ · 160 ГБ NVMe', aside: <Money dirams={34900} locale={locale} /> },
                { value: 'ded', label: 'Выделенный', description: 'Под заказ', disabled: true },
              ]} />
              <SegmentedControl label="Срок оплаты" value={period} onValueChange={setPeriod} items={[{ value: '1', label: '1 месяц' }, { value: '3', label: '3 месяца −5%' }, { value: '6', label: '6 месяцев −10%' }, { value: '12', label: 'Год −15%' }]} />
              <Tabs label="Разделы сервера" items={[
                { value: 'overview', label: 'Обзор', content: <div className="grid gap-4 sm:grid-cols-3"><Meter label="Процессор" value={23}><span className="text-xl font-semibold">23%</span></Meter><Meter label="Память" value={61} tone="apricot"><span className="text-xl font-semibold">2,4 из 4 ГБ</span></Meter><Meter label="Диск" value={30}><span className="text-xl font-semibold">24 из 80 ГБ</span></Meter></div> },
                { value: 'access', label: 'Доступ', content: <div className="flex flex-col gap-3"><CodeLine code="ssh root@203.0.113.24" /><SecretField label="Пароль root" warning="Смените пароль после первого входа." onReveal={() => new Promise((r) => setTimeout(() => r('kT9#vQ2m!xLp'), 400))} /></div> },
                { value: 'empty', label: 'Снимки', content: <EmptyState title="Снимков пока нет" action={<Button variant="secondary" size="sm">Сделать снимок</Button>}>Снимок сохраняет диск целиком. На первом этапе их делает инженер по заявке.</EmptyState> },
              ]} />
            </Panel>
          </Section>

          <Section title="Шаблоны" description="Карта регионов, ход заказа, таблица, сообщения.">
            <div id="patterns" className="grid gap-1.5 lg:grid-cols-[1.1fr_1fr]">
              <Panel className="items-center"><RegionMap regions={REGIONS} width={420} locale={locale} /></Panel>
              <Panel>
                <h3 className="text-md font-semibold">Заказ №1042</h3>
                <OrderProgress current={2} progress={0.4} steps={['Заказ', 'Оплата', 'Установка', 'Доступ']} />
                <DataRow label="Тариф">VPS-2, Душанбе</DataRow>
                <DataRow label="Срок">3 месяца</DataRow>
                <DataRow label="К оплате"><Money dirams={62415} locale={locale} /></DataRow>
                <Callout tone="info" title="Сервер готовит инженер">Обычно это занимает до двух часов в рабочее время. Пароль придёт сюда и на почту.</Callout>
              </Panel>
            </div>
            <div className="mt-1.5 flex flex-col gap-1.5">
              <Table aria-label="Счета">
                <thead><tr><Th>Счёт</Th><Th>Дата</Th><Th>Услуга</Th><Th className="text-right">Сумма</Th><Th>Статус</Th></tr></thead>
                <tbody>
                  <Tr><Td className="font-medium">INV-2026-0311</Td><Td>3 дек</Td><Td>VPS-2 · 3 мес</Td><Td className="text-right"><Money dirams={62415} locale={locale} /></Td><Td><Badge tone="warn">Ожидает оплаты</Badge></Td></Tr>
                  <Tr selected><Td className="font-medium">INV-2026-0298</Td><Td>18 ноя</Td><Td>Домен ayon.tj</Td><Td className="text-right"><Money dirams={15000} locale={locale} /></Td><Td><Badge tone="ok">Оплачен</Badge></Td></Tr>
                  <Tr><Td className="font-medium">INV-2026-0270</Td><Td>2 ноя</Td><Td>Возврат</Td><Td className="text-right"><Money dirams={-2800} locale={locale} /></Td><Td><Badge tone="mute">Возвращён</Badge></Td></Tr>
                </tbody>
              </Table>
              <Callout tone="warn" title="Счёт оплатите до 10 декабря">После этого заказ отменится и место в стойке освободится.</Callout>
              <Callout tone="bad" title="Не удалось создать сервер">Инженер уже получил задачу и свяжется с вами. Деньги не списаны повторно.</Callout>
            </div>
          </Section>
        </PageBody>
      </AppShell>
    </LocaleProvider>
  );
}
