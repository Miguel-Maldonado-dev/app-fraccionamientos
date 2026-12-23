import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Servidor propio (deploy/vps): .next/standalone trae solo lo necesario para correr con `node server.js`.
  output: "standalone",
  // Solo en desarrollo: abrir el servidor desde el celular por la IP de la red local
  // (p. ej. http://192.168.1.222:3000). Sin esto Next.js bloquea sus scripts y la página no es interactiva.
  allowedDevOrigins: ["192.168.*.*", "10.*.*.*"],
  // La ruta del recibo lee el logotipo del disco (src/features/pagos/recibo/logo.ts); el trazado
  // de archivos no lo detecta solo. La clave es un glob de picomatch: los corchetes van escapados.
  outputFileTracingIncludes: {
    "/api/recibos/\\[pagoId\\]": ["./public/brand/weadmi-logotipo-recibo-v2.png"],
    "/api/cobranza/recibos/\\[pagoId\\]": ["./public/brand/weadmi-logotipo-recibo-v2.png"],
    "/api/cobranza/recibos-extra/\\[pagoId\\]": ["./public/brand/weadmi-logotipo-recibo-v2.png"],
  },
};

export default nextConfig;
