# Integración Android de voz — palabra «Clara»

## Objetivo funcional

La palabra de activación inicial será **Clara**. El nombre debe poder cambiarse después desde los ajustes, pero el detector solo podrá reconocer una palabra personalizada cuando exista el modelo acústico correspondiente; cambiar el texto de ajustes no entrena el detector.

## Arquitectura

- **Interfaz compartida:** conservar `assistant.js` para el diálogo, las confirmaciones y las operaciones contables.
- **Puente Capacitor:** exponer acciones nativas para pedir permisos, iniciar/detener el servicio y recibir el evento de activación.
- **Motor de palabra clave:** Porcupine Android, con modelo personalizado `.ppn` generado para «Clara».
- **Servicio Android:** servicio de primer plano de tipo micrófono, notificación persistente y gestión correcta del ciclo de vida.
- **Reconocimiento de comandos:** después de detectar «Clara», pasar el micrófono al flujo de conversación ya existente; evitar que el detector y el reconocimiento de voz compitan por el micrófono.
- **Credenciales:** AccessKey fuera del repositorio y fuera del código público. No se debe pegar en chats, commits ni archivos versionados.
- **Modelo acústico:** se incorpora como recurso de la app cuando esté disponible; no se debe inventar ni sustituir por un detector de texto.

## Secuencia

1. La persona activa explícitamente la escucha desde la app y concede el permiso de micrófono.
2. Android inicia el servicio y muestra su notificación persistente.
3. Porcupine escucha localmente la palabra «Clara».
4. Al detectarla, el servicio detiene temporalmente el detector para liberar el micrófono y notifica a la app.
5. La app pregunta «¿Me necesitas?» y aplica la lógica de sí/no ya implementada.
6. Si la respuesta es afirmativa, procesa la instrucción completa; si es negativa o vence el tiempo de espera, cierra el diálogo y reinicia el detector.
7. La frase de cierre configurada termina la conversación y devuelve el servicio al modo de espera.

## Requisitos y límites Android

- Declarar permisos de micrófono y servicio de primer plano con tipo `microphone`, además de notificaciones según la versión del sistema.
- Solicitar permisos mientras la actividad está visible; no iniciar silenciosamente el micrófono desde segundo plano.
- Mostrar notificación persistente mientras el servicio usa el micrófono.
- Respetar la pantalla de bloqueo del teléfono. El asistente no debe saltarse PIN, huella ni reconocimiento facial del sistema.
- El usuario debe poder detener la escucha desde la notificación y desde los ajustes.
- Android, el fabricante y el ahorro de batería pueden detener o restringir el servicio. Una detención forzada desde Ajustes impide que siga escuchando.
- Probar por separado pantalla apagada, cambio a Google Maps, retorno a la app, reinicio del teléfono, ahorro de batería y detención forzada.
- La escucha continua debe activarse solo por decisión explícita y debe explicarse claramente.

## Credenciales y modelo pendientes

- Picovoice AccessKey, guardada como secreto de GitHub Actions o inyectada localmente en el entorno de compilación; nunca en el repositorio.
- Modelo personalizado `.ppn` para «Clara» y el archivo de idioma `.pv` si la configuración del idioma lo requiere.
- Confirmar la plataforma/arquitectura del modelo para Android antes de compilar.

## Plan de implementación

### Etapa 1 — Preparación (sin APK)
- [x] Confirmar rama experimental y flujo actual de compilación.
- [x] Confirmar que el APK actual no incluye servicio persistente de palabra clave.
- [ ] Definir el contrato del puente JS/nativo y el evento de activación.
- [ ] Diseñar el parche de manifiesto y el servicio nativo para el proyecto Android que Capacitor genera desde cero.
- [ ] Mantener desactivada la generación de APK hasta completar el código y disponer de los recursos/secretos requeridos.

### Etapa 2 — Servicio y motor
- [ ] Añadir la dependencia Android de Porcupine.
- [ ] Implementar el servicio de primer plano y notificación.
- [ ] Añadir plugin Capacitor y conexión con `assistant.js`.
- [ ] Incorporar el modelo «Clara» y la AccessKey mediante configuración segura.
- [ ] Evitar competencia por el micrófono y eco de la voz del asistente.

### Etapa 3 — Validación y compilación
- [ ] Revisar permisos, manifiesto, ciclo de vida y manejo de errores.
- [ ] Ejecutar pruebas automatizadas y revisión del código.
- [ ] Solo cuando esté completo, habilitar una compilación APK de prueba.
- [ ] Probar en un Android físico y corregir antes de entregar el APK.

## Seguridad contable

La detección de «Clara» solo abre el diálogo. No crea, elimina ni modifica movimientos por sí sola. Las operaciones contables conservan sus confirmaciones explícitas.


## Hallazgos técnicos de la revisión

- El código actual de `assistant.js` usa reconocimiento continuo del navegador para detectar la palabra clave y detiene esa escucha cuando `document.hidden` pasa a verdadero. Por tanto, el comportamiento actual no puede cumplir la escucha persistente en segundo plano.
- El flujo de conversación existente depende del WebView: reproduce «¿Me necesitas?», interpreta sí/no y procesa la instrucción con la lógica contable actual. El servicio nativo todavía no está conectado a ese flujo.
- La integración de Porcupine para una palabra personalizada necesita el archivo real `.ppn`; para detección en español necesita también el modelo de idioma `.pv` correspondiente. No basta con guardar «Clara» como texto en preferencias. La guía oficial confirma el uso de `setKeywordPaths` y `setModelPath`. (Documentación oficial: https://picovoice.ai/docs/quick-start/porcupine-android/)
- Android 14 y posteriores exigen declarar el tipo `microphone` y el permiso `FOREGROUND_SERVICE_MICROPHONE`, además de `RECORD_AUDIO`. El servicio debe iniciarse cuando la app está visible y el permiso está concedido; Android aplica restricciones al inicio desde segundo plano. (Documentación oficial: https://developer.android.com/about/versions/14/changes/fgs-types-required)
- No se debe prometer que el servicio podrá abrir automáticamente la pantalla o iniciar cualquier otro reconocedor de voz mientras la app está detrás de Google Maps o con el teléfono bloqueado. Android limita los inicios de actividad desde segundo plano y el acceso al micrófono está sujeto a restricciones de uso. El diseño debe contemplar una notificación persistente y una acción explícita para volver al asistente cuando el sistema no permita reabrirlo automáticamente.
- Picovoice indica que el comportamiento en segundo plano depende del sistema operativo y no se puede garantizar en todas las versiones. (https://picovoice.ai/docs/faq/porcupine/)

## Decisión de experiencia pendiente antes de cerrar la arquitectura

Para el modo con pantalla apagada o Miappcontable detrás de Google Maps, hay dos niveles distintos:
1. **Detección persistente:** el servicio escucha «Clara» y publica una notificación al detectarla.
2. **Conversación totalmente manos libres:** además de detectar, debe poder hablar, escuchar la respuesta y entregar el comando al WebView sin que Android bloquee el acceso al micrófono o el inicio de la interfaz.

La opción 2 requiere una integración nativa más amplia que el puente actual de SpeechRecognition. No se marcará como terminada ni se generará APK hasta validar ese recorrido en Android real. Si el sistema no permite continuar sin interacción, se informará claramente y se ofrecerá la notificación como alternativa; nunca se intentará eludir el bloqueo del teléfono.

## Estado actualizado de la etapa 1

- [x] Auditar el flujo actual de detección y conversación en `assistant.js`.
- [x] Confirmar que el reconocimiento web actual se detiene al pasar a segundo plano.
- [x] Documentar restricciones de servicios de micrófono en Android 14+ y límites de apertura de interfaz.
- [ ] Definir si el primer prototipo acepta tocar la notificación cuando Android no permita continuar en manos libres.
- [ ] Implementar y probar el servicio nativo, plugin Capacitor y ciclo completo antes de habilitar cualquier compilación.


## Alcance acordado para la primera versión

- Google Maps queda fuera del uso previsto: si el usuario abre Google Maps, la escucha de Clara se pausa y no se intenta mantener una conversación encima de Maps.
- Al volver a Miappcontable, la persona podrá reanudar la escucha desde la app. No se asumirá que Android permite reabrir el micrófono automáticamente en todos los casos.
- Se conserva como objetivo probar el modo de espera con pantalla apagada, mediante el servicio de primer plano y su notificación permanente, sujeto a las restricciones del fabricante y de Android.
- No se solicitará ni se intentará eludir el PIN, huella o reconocimiento facial de la pantalla de bloqueo del teléfono.
- La primera versión prioriza estabilidad dentro de Miappcontable antes que compatibilidad simultánea con otras apps.

## Bloqueos reales para completar la integración

El repositorio todavía no contiene el recurso acústico exportado para «Clara» ni una AccessKey de Picovoice configurada en el entorno de compilación. Sin ambos elementos no es posible inicializar y validar el detector. La AccessKey no debe enviarse por chat ni guardarse en el repositorio. El archivo `.ppn` y el modelo `.pv` deben exportarse para Android y para el idioma elegido desde Picovoice Console.

El acceso a Picovoice Console y la gestión de credenciales deben realizarse con ayuda de un adulto responsable. Cuando estén disponibles los recursos, se podrán incorporar de forma segura al proceso de compilación. Hasta entonces no se declarará terminada la integración ni se generará APK.

## Estado tras la decisión del usuario

- [x] Excluir Google Maps del uso de Clara en la primera versión.
- [x] Mantener el objetivo de escucha en espera con pantalla apagada, sujeto a pruebas reales.
- [ ] Añadir el servicio Android y el plugin Capacitor al proyecto generado.
- [ ] Conectar el evento nativo con el diálogo «¿Me necesitas?» y la lógica existente.
- [ ] Recibir los modelos acústicos y configurar la credencial de forma segura.
- [ ] Revisar el proyecto completo sin ejecutar la compilación APK.
