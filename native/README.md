# Prototipo nativo de voz de Miappcontable

Esta carpeta pertenece a la rama experimental `voice-native-prototype`. No se publica en GitHub Pages y no cambia la aplicación de producción.

## Objetivo

Mantener la aplicación web actual y preparar una envoltura nativa multiplataforma con Capacitor, compartiendo la lógica contable y Supabase, pero usando servicios nativos para voz cuando el navegador no sea suficiente.

## Flujo funcional común

1. El usuario activa el asistente mediante el mecanismo admitido por el sistema operativo.
2. El asistente pregunta: «¿Necesitas algo?».
3. Espera una respuesta.
4. Si la respuesta es negativa, se despide y termina la sesión.
5. Si es afirmativa o contiene una instrucción, inicia el diálogo de captura.
6. Solicita los datos faltantes uno por uno.
7. Resume la operación y pide confirmación explícita.
8. Solo después de confirmar ejecuta la operación existente y anuncia el resultado.
9. Si no hay respuesta, aplica el cierre por inactividad ya definido en la lógica actual.

## Arquitectura propuesta

- **Interfaz y lógica compartida:** conservar `index.html`, `assistant.js` y `offline.js` como base.
- **Contenedor móvil:** Capacitor para generar proyectos Android e iOS.
- **Puente de voz:** interfaz JavaScript pequeña y común para solicitar escucha, detener escucha y reproducir voz.
- **Android:** módulo nativo para permisos y sesión de micrófono. La detección de palabra de activación en segundo plano requerirá un servicio de primer plano visible y un motor de detección local; no se debe asumir que Android permitirá iniciarlo desde cualquier estado.
- **iOS:** App Intents/App Shortcuts para que Siri invoque la acción «Activar mi asistente». La conversación posterior usa servicios nativos de reconocimiento y síntesis. iOS no ofrece a una app ordinaria escucha continua ilimitada de una palabra personalizada en segundo plano.
- **Datos:** continuar usando la autenticación y la base de datos Supabase existentes. No crear tablas ni cambiar RLS para esta primera fase.

## Reglas de seguridad y privacidad

- La escucha permanente no se activa silenciosamente.
- Mostrar y explicar los permisos del micrófono.
- En Android, mostrar la notificación persistente que corresponda al servicio de micrófono.
- En iPhone, iniciar por acción explícita de Siri/Atajo y respetar las interrupciones del sistema.
- No enviar audio bruto a Supabase ni guardar grabaciones en esta fase.
- No ejecutar movimientos, borrados ni otras operaciones contables sin la confirmación ya implementada.
- Si el sistema suspende o interrumpe la escucha, informar al usuario y ofrecer reactivación.

## Fases y criterios de prueba

### Fase A — Preparación
- Verificar que el proyecto web se pueda empaquetar sin alterar su funcionamiento.
- Definir la interfaz del puente nativo de voz.
- Mantener la rama `main` intacta.

### Fase B — Prototipo iOS
- Crear App Intent/Atajo «Activar mi asistente».
- Verificar que Siri abre/invoca la app y que se inicia el saludo.
- Verificar reconocimiento y síntesis de voz en primer plano.
- Probar interrupciones, permisos y retorno desde Siri.

### Fase C — Prototipo Android
- Crear la integración nativa de voz.
- Probar activación manual y servicio visible de micrófono.
- Evaluar detección local de palabra clave, consumo de batería y restricciones de segundo plano.
- No declarar compatible la activación con pantalla bloqueada o Google Maps hasta probarlo en equipos reales.

### Fase D — Integración y regresión
- Probar preguntas secuenciales, respuesta «no», confirmaciones y cancelaciones.
- Verificar que el asistente no se escuche a sí mismo.
- Verificar que una operación no se ejecute dos veces.
- Comprobar que cuentas, movimientos, deudas, exportaciones, autenticación y sincronización sigan funcionando.
- Comparar con la versión de producción antes de cualquier publicación.

## Limitaciones de pruebas

Las pruebas de JavaScript y los flujos simulados se pueden automatizar. La integración real de Siri requiere Xcode/macOS y un dispositivo o simulador iOS compatible. La integración Android requiere Android SDK y pruebas en dispositivo físico. Una prueba de navegador no demuestra que el micrófono funcione en segundo plano.

## Estado

- Rama aislada creada desde `main`.
- No se han cambiado archivos de producción.
- No se han cambiado datos, tablas, políticas ni funciones de Supabase.
- Pendiente: crear el esqueleto Capacitor y los puentes nativos después de validar la configuración de compilación disponible.

## Preparación de compilación Android

Se añadió el flujo `.github/workflows/android-debug.yml` para generar un APK de depuración en GitHub Actions, sin modificar la rama de producción. Se ejecuta al enviar cambios relevantes a `voice-native-prototype` o manualmente desde la pestaña Actions.

El flujo instala dependencias, copia los recursos web, genera el proyecto Android con Capacitor, sincroniza los archivos y compila `app-debug.apk`. El APK se publica como artefacto temporal de la ejecución durante 14 días.

**Alcance actual:** este APK sería un contenedor Android de la aplicación web. No incluye todavía el servicio nativo de detección de palabra de activación ni escucha en segundo plano. Esos componentes requieren desarrollo Android adicional y pruebas físicas. La compilación automática tampoco sustituye las pruebas de permisos, audio, sesión, sincronización y funcionamiento con Google Maps abierto.
