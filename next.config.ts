import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // No imprimir en la terminal los argumentos de las Server Actions: el login recibe contraseñas.
  logging: {
    serverFunctions: false,
  },
  experimental: {
    optimizePackageImports: ["lucide-react", "recharts"],
  },
};

export default nextConfig;
