// @ayon/ui — UI-кит AYON cloud. Спецификация: openspec/changes/add-ui-kit (после архива — openspec/specs/ui-kit).
export { cn } from './lib/cn.js';
export { formatMoney } from './lib/money.js';
export { LocaleProvider, useLocale } from './lib/i18n.js';
export { LinkProvider } from './lib/link.js';
export { ThemeScript } from './components/theme-script.js';
export { t, uiStrings, type UiStringKey } from './lib/strings.js';
export { mapDots, project, MAP_ASPECT } from './lib/tj-map.js';

export { Button, buttonClasses, type ButtonProps } from './components/button.js';
export { Field, Input, Textarea, Select, Checkbox, type FieldProps } from './components/field.js';
export { DocumentField, type DocumentFieldProps } from './components/document-field.js';
export { Switch } from './components/switch.js';
export { Badge, StatusPill, type Tone } from './components/badge.js';
export { Section, Panel, DataRow, Meter, Callout, EmptyState } from './components/surface.js';
export { Table, Th, Td, Tr } from './components/table.js';
export { RadioCardGroup, SegmentedControl, Tabs, type Choice } from './components/choice.js';
export { Dialog, Menu, MenuHeader, MenuItem, MenuSeparator, Tooltip } from './components/overlay.js';
export { AppShell, AccountSwitcher, type NavItem, type NavGroup } from './components/shell.js';
export { ThemeSwitch } from './components/theme-switch.js';
export { Logo } from './components/logo.js';
export { Breadcrumbs, PageHeader, PageBody } from './components/page.js';
export { WizardFooter, OrderProgress } from './components/flow.js';
export { Money } from './components/money.js';
export { SecretField, CodeLine } from './components/secret.js';
export { RegionMap, type MapRegion } from './components/region-map.js';
export { TicketFeed, AttachmentPicker, readyAttachmentIds, fileSize, ticketTime, type TicketFeedMessage, type TicketFile, type PickedFile } from './components/ticket.js';
