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
