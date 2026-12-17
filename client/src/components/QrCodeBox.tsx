import React, { useEffect, useState } from 'react';
import QRCode from 'qrcode';

interface QrCodeBoxProps {
  url: string;
  size?: number;
  className?: string;
}

export const QrCodeBox: React.FC<QrCodeBoxProps> = ({
  url,
  size = 200,
  className = '',
}) => {
  const [dataUrl, setDataUrl] = useState<string>('');

  useEffect(() => {
    let active = true;
    QRCode.toDataURL(url, {
      width: size * 2,
      margin: 2,
      color: {
        dark: '#23140D',
        light: '#FFFBF0',
      },
    })
      .then((res) => {
        if (active) setDataUrl(res);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [url, size]);

  return (
    <div
      className={`inline-flex items-center justify-center rounded-xl bg-[#FFFBF0] p-2 border border-[#D7C39C] shadow-sm ${className}`}
      style={{ width: size, height: size }}
    >
      {dataUrl ? (
        <img
          src={dataUrl}
          alt={`Mã QR vào phòng ${url}`}
          className="w-full h-full object-contain rounded-lg"
        />
      ) : (
        <div className="w-full h-full rounded-lg bg-[#EFE3C8] animate-pulse" />
      )}
    </div>
  );
};
