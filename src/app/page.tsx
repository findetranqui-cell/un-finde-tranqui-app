import Link from "next/link";

export default function Home() {
  return (
    <main className="flex min-h-screen items-center justify-center bg-slate-50 px-6 text-slate-900">
      <section className="max-w-2xl rounded-xl bg-white p-10 shadow-sm">
        <p className="text-sm font-semibold uppercase tracking-wide text-blue-700">
          Sistema de inventario
        </p>
        <h1 className="mt-3 text-4xl font-bold">Un Finde Tranqui</h1>
        <p className="mt-4 text-lg text-slate-600">
          Base inicial de la aplicación web. El registro de productos será desarrollado durante el Sprint 1.
        </p>
        <Link
          className="mt-8 inline-block rounded-md bg-blue-700 px-5 py-3 font-medium text-white"
          href="/"
        >
          Inicio
        </Link>
      </section>
    </main>
  );
}
