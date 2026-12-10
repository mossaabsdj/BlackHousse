import { ADMIN_THEME_BOOT_SCRIPT } from "@/app/component/Admin/kit/themeConfig";

export const metadata = {
  title: "Administration – BlackHousse",
  robots: { index: false, follow: false },
};

export default function AdminLayout({ children }) {
  return (
    <>
      {/* Applies the saved admin colour theme before the first paint */}
      <script dangerouslySetInnerHTML={{ __html: ADMIN_THEME_BOOT_SCRIPT }} />
      {children}
    </>
  );
}
