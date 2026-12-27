# HA Analyst Tools · revisión 26.12.027

Base `c731579629f8b4117756514f221de61559a138db`. Candidato independiente; no despliegue. Ningún acceso a HA real ni proveedor IA, ninguna credencial ni inventario doméstico: solo fixtures sintéticas. La versión de producto `26.12.027` se obtiene del primer encabezado de CHANGELOG; `package.json.releaseVersion` conserva el literal `26.12.027` y npm usa SemVer `26.12.270` según la regla canónica Entropy Map `YY.MM.(DD*10+N)` a partir de `YY.MM.NDD`. Las pruebas exigen concordancia con el manifiesto y ambas versiones del lockfile. Añadir entrada al historial, actualizar releaseVersion y versión package-lock/package.json y verificar `npm test`.

## Seguridad y dependencias (registro npm oficial, sin --force)

| Dependencia directa | Antes | Después |
|---|---:|---:|
| Vite | 6.4.3 | 6.4.6 |
| typescript-eslint | 8.58.1 | 8.77.0 |
| PostCSS | 8.5.9 | 8.5.35 |
| SheetJS | 0.18.5 | 0.20.3 |
| Anthropic SDK | 0.86.1 | eliminado (sin import) |
| OpenAI SDK | 6.33.0 | eliminado (sin import) |
| React / React DOM | 18.3.1 | sin cambios |
| TypeScript | 5.6.3 | sin cambios |

`npm audit` inicial: 22 entradas (1 baja, 12 moderadas, 7 altas, 2 críticas). Tras retirar SDK no usados y `npm audit fix --ignore-scripts`: 1 alta, SheetJS. npm registry no ofrece parche para esta librería: documentación oficial indica descargar 0.20.3 de `https://cdn.sheetjs.com/xlsx-0.20.3/xlsx-0.20.3.tgz` (integridad SHA-512 fijada en lockfile). Implementación exporta el mismo formato XLSX y conserva fórmulas aparentes como texto; pruebas de escritura y relectura sintéticas. `npm audit` final 0 entradas en fecha de revisión, no garantía futura. Sin saltar majors ni cambiar pipeline Docker/CI. Fuentes: https://registry.npmjs.org/ ; https://github.com/advisories/GHSA-p4f5-76q4-ffq7 ; https://github.com/advisories/GHSA-4r6h-8v6p-xvw6 ; https://github.com/advisories/GHSA-5pgg-2g8v-p4x9 ; https://docs.sheetjs.com/docs/getting-started/installation/frameworks/ .

## Hallazgos corregidos

- P0: importar JSON realizaba `connected=true` y reemplazaba el URL de conexión por metadata del archivo; posibilitaba uso del token con un destino distinto. Ahora valida la forma y tamaño (16 MiB, 100000 entidades), mantiene URL configurada, desconecta y elimina el token. Cambiar URL o credenciales obliga a reconectar. JSON ligero y parcial normaliza secciones ausentes; errores no sustituyen inventario.
- P0: el bucle IA ejecutaba cualquier nombre devuelto por el modelo aunque no se hubiera habilitado. Nueva comprobación en ejecución, autorización de cada acción, conexión activa comprobada y parámetros completos, no ejecutar si cambian las credenciales. Selección de una lista vacía ya no vuelve a incluir todos los elementos. Las herramientas no se ofrecen en modo offline.
- P0: JSON manual incorrecto se convertía en objeto vacío y podía ampliar el destino de acciones. Ahora error de validación y confirmación explícita de cambios; la API REST recibe selectores de destino en datos de la llamada, no en objeto target anidado (https://contributors.home-assistant.io/core/internals/rest-api/#post-apiservicesdomainservice). No siguen redirecciones ni cookies.
- P0: proxy Vite dev admitía destinos dinámicos sin restricción de origen ni transporte y registraba respuesta de error potencialmente sensible. Ahora solo loopback y origen local, HTTP(S), solo rutas API para HA, no credenciales en URL, no cookies ni logs de cuerpos/rutas, timeout y rechazo de redirects. Producción usa fetch directo, no este proxy. No exponer ni reverse-proxy del servidor de desarrollo.
- P1: historial visible y cabecera responsive; API HA adapta navegación móvil; se eliminó origen CORS fijo en mensajes.

## Verificación y límites

- `npm test`: 7 pruebas Node, `npm run lint`, `npm run build`: correctos. Edge 1280/390: versión, importación inválida/ligera, conexión mock y desconexión, exportación XLSX, API y agente deshabilitados offline. Operación sintética: JSON inválido y cancelar no originan POST, confirmación genera exactamente un POST interceptado con `entity_id` a nivel raíz. Red externa abortada; proxy rechaza origen externo y protocolo inválido antes de ejecutar. Prueba `node tests/release-quality.browser.mjs` con `PLAYWRIGHT_MODULE` y `CHROME_PATH` de Edge/Chrome (servidor local temporal), `HA_TEST_PORT` opcional.
- Piloto Bun 1.5.0 con dependencias ya instaladas por npm: 7/7 pruebas y build sin cambiar lockfile/pipeline. No se afirma mejora de tiempos de instalación, ni equivalencia de Docker o CI. Mantener npm/Node hasta prueba aislada de `bun install --frozen-lockfile`, imágenes y deploy; sin migración ciega.
- Pendiente: test de integración con HA de laboratorio, registros WebSocket de áreas y entidades, compatibilidad de cada proveedor IA, importación de zonas, opción granular para escenas/scripts. No se verificaron dispositivos, credenciales reales, TLS ni CORS del entorno del usuario. Los datos enviados conscientemente a proveedores IA permanecen fuera del control de esta app; la política de ejecución no garantiza que un modelo no divulgue contenido previamente enviado.
