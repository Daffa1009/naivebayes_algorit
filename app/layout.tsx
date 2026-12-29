import './globals.css';

export const metadata = {
  title: 'Naïve Bayes — Klasifikasi Kategorikal',
  description: 'Aplikasi klasifikasi Categorical Naïve Bayes: dasbor, prediksi, prior & likelihood, evaluasi, dan insight AI.',
};

const themeScript = `(function(){try{var t=localStorage.getItem('nb-theme');if(t==='dark')document.documentElement.setAttribute('data-theme','dark');}catch(e){}})();`;

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="id" suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: themeScript }} />
      </head>
      <body>{children}</body>
    </html>
  );
}
