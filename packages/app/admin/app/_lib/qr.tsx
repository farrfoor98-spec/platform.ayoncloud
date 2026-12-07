'use client';
import { useEffect, useState } from 'react';
import QRCode from 'qrcode';

/** QR-код ссылки otpauth:// для приложения-аутентификатора. Рисуется в браузере, секрет никуда не уходит. */
export function QrCode({ value, label, size = 184 }: { value: string; label: string; size?: number }) {
  const [svg, setSvg] = useState('');
  useEffect(() => {
    QRCode.toString(value, { type: 'svg', margin: 1, width: size }).then(setSvg, () => setSvg(''));
  }, [value, size]);
  return <div role="img" aria-label={label} className="rounded-md border border-line bg-surface p-2" style={{ width: size + 16, height: size + 16 }} dangerouslySetInnerHTML={{ __html: svg }} />;
}
