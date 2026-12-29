# Matriz de pruebas del prototipo de voz

| Caso | Resultado esperado | Estado |
|---|---|---|
| Siri invoca Atajo en iPhone | App recibe evento de activación | Pendiente de Mac/iPhone |
| Android recibe permiso de micrófono | Servicio permitido y notificación visible | Pendiente de Android SDK/teléfono |
| Se detecta activación | Asistente pregunta «¿Necesitas algo?» | Pendiente |
| Respuesta «no» | Despedida y cierre | Pendiente |
| Respuesta «sí» | Escucha instrucción | Pendiente |
| Instrucción incompleta | Pregunta solo por el dato faltante | Pendiente |
| Operación completa | Resume y pide confirmación | Pendiente |
| Usuario confirma | Ejecuta una sola vez | Pendiente |
| Usuario cancela | No modifica datos | Pendiente |
| Asistente termina de hablar | No se reconoce a sí mismo | Pendiente |
| App pasa a segundo plano | Comportamiento acorde al SO, sin promesas de escucha | Pendiente |
| Supabase sin conexión | No pierde ni duplica operaciones | Pendiente |
| Funciones contables existentes | Sin regresiones | Pendiente |

Las pruebas automáticas de JavaScript no sustituyen las pruebas de micrófono, Siri ni servicios en segundo plano en dispositivos reales.
