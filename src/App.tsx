import { useLayout } from './layouts';
import { useUrlSync } from './state/url';
import './styles.css';

export default function App() {
  useUrlSync();
  // 画面レイアウトはテーマ（system）と設定（画面構成）で決まる。src/layouts/index.tsx
  const Layout = useLayout();
  return <Layout />;
}
