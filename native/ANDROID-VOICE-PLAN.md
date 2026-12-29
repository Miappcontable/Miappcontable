# Integración Android de voz

## Diseño previsto

- Crear un plugin Capacitor propio para exponer al JavaScript de Miappcontable: solicitar permisos, iniciar escucha, detener escucha y entregar transcripciones.
- La activación en segundo plano requerirá un servicio de primer plano con tipo de servicio de micrófono, notificación visible y permisos adecuados a la versión de Android.
- Evaluar un motor local de detección de palabra clave. No se debe usar reconocimiento continuo remoto como sustituto de un detector de activación.
- Al detectar la palabra configurada, iniciar el flujo de conversación: «¿Necesitas algo?».
- No ejecutar operaciones contables sin confirmación explícita.

## Límites

Android restringe el inicio de servicios de micrófono desde segundo plano y el acceso al micrófono cuando la app no está en un estado permitido. El comportamiento con pantalla bloqueada, ahorro de batería y Google Maps abierto debe validarse en teléfonos reales.

## Pruebas pendientes

- Permisos concedidos/denegados.
- Servicio y notificación visibles.
- Activación con app en primer plano y segundo plano.
- Interrupciones y ahorro de batería.
- Falsos positivos, eco de la voz del asistente y consumo de batería.
