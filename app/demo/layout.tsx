import { AppShell } from "../components/AppShell";

export const metadata = { title: { default: "Demo", template: "%s · Demo · Intent" } };

export default function DemoLayout({ children }: { children: React.ReactNode }) {
  return <AppShell mode="demo">{children}</AppShell>;
}
