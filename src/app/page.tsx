import { redirect } from "next/navigation";

export default function Home() {
  // Cuando exista autenticación: si no hay sesión, redirigir a /login.
  redirect("/dashboard");
}
