# Integración iOS con Siri

## Diseño previsto

- Registrar un App Intent con el título «Activar mi asistente».
- Exponer un App Shortcut para que el usuario pueda invocarlo con Siri.
- El intent abre o activa Miappcontable y entrega el evento de activación al puente nativo.
- La app presenta la pregunta inicial «¿Necesitas algo?» y continúa el diálogo usando reconocimiento y síntesis de voz nativos.
- El nombre personalizado configurado dentro de Miappcontable se conserva como nombre conversacional, no como palabra de activación de Siri.

## Límites

Siri puede invocar el Atajo con una frase como «Oye Siri, activa mi asistente». iOS no permite que una aplicación ordinaria mantenga escucha continua ilimitada de una palabra personalizada mientras está suspendida. Si el sistema interrumpe o suspende la app, se debe pedir reactivación.

## Pruebas pendientes

- App Intent invocable desde Siri.
- Inicio en app cerrada y app en segundo plano.
- Permiso de micrófono y reconocimiento.
- Retorno a la app y continuidad de la conversación.
- Interrupciones por navegación, llamadas y bloqueo de pantalla.

La compilación y prueba real requieren Xcode en macOS y un dispositivo iOS compatible.
