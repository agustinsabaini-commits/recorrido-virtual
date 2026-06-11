# PROMPT DE ARQUITECTURA: TOUR INMOBILIARIO 360
## Para ejecutar en Claude Code o terminal de VS Code

---

## DESCRIPCION DEL PROYECTO

Aplicacion web progresiva (PWA) para asesores inmobiliarios del mercado argentino.
Permite fotografiar una propiedad desde el celular y generar un tour virtual 360 con
modo VR Cardboard, compartible por WhatsApp con un solo link. Sin instalacion para el
cliente final, funciona directo desde el navegador.

---

## STACK TECNOLOGICO

- React 18 + Vite
- Three.js (visor 360 con esfera invertida)
- Firebase Firestore + Storage (base de datos y fotos)
- React Router v6 (navegacion)
- PWA con vite-plugin-pwa (funciona en iOS y Android)
- Vercel para deploy (gratuito)

---

## PASO 1: CREAR CUENTA FIREBASE (5 minutos)

1. Ir a https://console.firebase.google.com
2. Crear nuevo proyecto (nombre sugerido: tour-inmobiliario)
3. Desactivar Google Analytics (no es necesario)
4. En el panel: click en "</>" (agregar app web)
5. Registrar app, copiar el objeto firebaseConfig
6. Ir a Build > Firestore Database > Create database > Start in test mode
7. Ir a Build > Storage > Get started > Start in test mode
8. Copiar las credenciales al archivo src/firebase/config.js

---

## PASO 2: INSTALACION DEL PROYECTO

Abrir terminal en VS Code y ejecutar:

```bash
# Navegar al proyecto
cd tour-inmobiliario

# Instalar dependencias
npm install

# Arrancar en modo desarrollo
npm run dev
```

La app estara disponible en http://localhost:5173

---

## PASO 3: CONFIGURAR FIREBASE

Abrir src/firebase/config.js y reemplazar los valores:

```javascript
const firebaseConfig = {
  apiKey: "PEGAR_TU_API_KEY",
  authDomain: "TU_PROJECT.firebaseapp.com",
  projectId: "TU_PROJECT_ID",
  storageBucket: "TU_PROJECT.appspot.com",
  messagingSenderId: "TU_SENDER_ID",
  appId: "TU_APP_ID"
}
```

---

## PASO 4: DEPLOY EN VERCEL (para compartir por WhatsApp)

```bash
# Instalar Vercel CLI
npm install -g vercel

# Deploy
vercel

# Seguir los pasos en pantalla
# La app queda en: https://tu-proyecto.vercel.app
```

---

## ESTRUCTURA DE ARCHIVOS

```
tour-inmobiliario/
├── index.html                          # Entry point HTML
├── vite.config.js                      # Config Vite + PWA
├── package.json                        # Dependencias
└── src/
    ├── main.jsx                        # Punto de entrada React
    ├── App.jsx                         # Router principal
    ├── index.css                       # Estilos globales (tema oscuro dorado)
    ├── firebase/
    │   └── config.js                   # Credenciales Firebase (EDITAR)
    ├── components/
    │   └── Viewer360.jsx               # Visor esfera 360 con Three.js + VR
    ├── utils/
    │   └── DeviceOrientationControls.js # Giroscopio para celular
    └── pages/
        ├── Home.jsx                    # Panel del asesor + lista propiedades
        ├── Capture.jsx                 # Captura de fotos por ambiente
        └── Tour.jsx                    # Tour 360 + modo Cardboard VR
```

---

## FLUJO DE USO

### Asesor (desde el celular):
1. Abre la PWA en el celular
2. Crea nueva propiedad: nombre + selecciona ambientes
3. Por cada ambiente: saca foto (la app guia el proceso)
4. Foto sube automaticamente a Firebase
5. Al terminar: link generado al instante
6. Comparte por WhatsApp

### Cliente (desde cualquier dispositivo):
1. Abre el link desde WhatsApp
2. Ve el tour 360 inmediatamente (sin instalacion)
3. Puede arrastrar para mirar alrededor
4. Puede cambiar de ambiente con las flechas o botones
5. Puede activar "Modo VR" y poner el celular en un Cardboard

---

## MODO VR CARDBOARD

Activar con el boton "Modo VR" en el tour.
El celular entra en pantalla dividida (ojo izquierdo / ojo derecho).
Girar la cabeza mueve la camara gracias al giroscopio.
Compatible con Google Cardboard y cualquier visor de cartón economico.
Costo del visor: entre ARS 2.000 y 5.000 en Mercado Libre.

---

## DIFERENCIAL COMPETITIVO

La mayoria de las apps de tour virtual (Matterport, Kuula, etc.) requieren:
- Pagar suscripcion mensual en dolares
- Camara 360 especial
- Esperar minutos u horas para procesar
- El cliente debe instalar una app

Esta app:
- Sin costo fijo (Firebase gratuito hasta 10GB de fotos)
- Solo con el celular del asesor
- Link listo en menos de 1 minuto
- El cliente abre desde WhatsApp, sin instalar nada

---

## PROXIMOS PASOS (version B - camara 360)

Cuando se quiera agregar soporte para camara Ricoh Theta o similar:
1. Agregar procesamiento de foto equirectangular (ya compatible con el visor)
2. Agregar hotspots clickeables entre ambientes (puntos de navegacion en el piso)
3. Agregar medidas y datos de la propiedad como overlays en el visor
Tiempo estimado de migracion: 1 dia de desarrollo

---

## SOPORTE TECNICO

Cualquier error de dependencias: borrar node_modules y correr npm install nuevamente.
Problemas con Firebase: verificar que Firestore y Storage esten en modo "test" en la consola.
Problemas de CORS en fotos: agregar dominio de Vercel a la lista blanca en Firebase Storage.
