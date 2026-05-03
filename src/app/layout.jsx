import '../styles/globals.css';

export const metadata = {
  title: 'Hypertension Management Tool',
  description: 'Clinical decision-support for hypertension diagnosis and treatment — HTN Canada 2025 & AHA/ACC 2025',
};

export default function RootLayout({ children }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
