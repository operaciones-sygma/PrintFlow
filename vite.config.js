import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'

// v10.84.204 — las páginas públicas (public/autoriza, public/foto: el cliente autoriza su prueba, el celular de Pre-prensa manda fotos) son HTML y JS
// sueltos que no pasan por Vite ni comparten nada con la app. Lo único que necesitan de la compilación es la dirección de la función pública: la lleva
// publico/config.js, que se escribe aquí con la MISMA VITE_SUPABASE_URL de la app (en las pruebas, la simulada; así nunca hablan con producción).
// scripts/probar-paginas-publicas.mjs revisa, después de compilar, que exista y apunte a una dirección https.
const configDeLasPaginasPublicas = () => {
  let texto = ''
  const armar = env => {
    const url = String(env.VITE_SUPABASE_URL || process.env.VITE_SUPABASE_URL || '').replace(/\/+$/, '')
    texto = `// v10.84.204 — lo escribe vite.config.js al compilar (configDeLasPaginasPublicas)\nwindow.PF_FUNCION = ${JSON.stringify(url ? url + '/functions/v1/evidencia-publica' : '')};\n`
  }
  return {
    name: 'config-de-las-paginas-publicas',
    configResolved(config) { armar(config.env || {}) },
    generateBundle() { this.emitFile({ type: 'asset', fileName: 'publico/config.js', source: texto }) },
    configureServer(server) {
      server.middlewares.use('/publico/config.js', (_req, res) => { res.setHeader('Content-Type', 'text/javascript; charset=utf-8'); res.end(texto) })
    },
  }
}

export default defineConfig({
  plugins: [react(), tailwindcss(), configDeLasPaginasPublicas()],
  server: {
    host: true,
    port: 3000
  },
  build: {
    rollupOptions: {
      output: {
        // Separa el vendor (cambia poco entre deploys -> mejor cache del navegador)
        // del codigo de la app. No altera ninguna logica.
        manualChunks: {
          react: ['react', 'react-dom'],
          supabase: ['@supabase/supabase-js'],
          icons: ['@phosphor-icons/react']
        }
      }
    }
  }
})
