# Historial de HA Analyst Tools

## 26.12.027 — 2026-12-27

- Historial de versiones accesible desde el panel, con versión visible.
- Inventarios JSON offline validados, incluidos exportaciones parciales y ligeras; no activan una conexión real ni cambian el destino de las credenciales.
- Las herramientas del agente se limitan a las anunciadas y conectadas, las acciones requieren confirmación explícita y deseleccionar todo no vuelve a incluir información.
- Proxy de desarrollo restringido al origen local, sin registrar rutas ni respuestas sensibles.
- API HA: los destinos del servicio se envían como datos REST, los JSON incorrectos se rechazan y las operaciones de escritura piden confirmación.
- Dependencias: revisión de seguridad compatible, Vite 6.4.6 y SheetJS 0.20.3, sin migrar React ni Vite de versión mayor.
- Credenciales del proveedor IA aisladas por destino; al cambiar proveedor o URL de OmniRoute se solicita clave nueva. Rechazo de redirecciones y recuperación de fallo de red.
- Correcciones de diseño móvil y pruebas de regresión aisladas.
