import { redirect } from "next/navigation";

export default function Home() {
  // UT-8: si no hay sesión, src/proxy.ts redirige a /login antes de llegar aquí.
  redirect("/dashboard");
}
