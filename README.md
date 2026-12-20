# Ritual

Habit tracker personal servido por Google Apps Script. La interfaz se abre como una aplicación web privada y usa una hoja de Google Sheets para guardar hábitos y registros diarios, sincronizados entre los dispositivos que accedan con la misma cuenta de Google.

## Preparar el proyecto de Apps Script

Se necesita Node.js y acceso a la cuenta de Google que será propietaria de la aplicación y la hoja. Antes de usar `clasp`, activa **Google Apps Script API** en la configuración de usuario de Apps Script.

1. Instala la herramienta de Google Apps Script y autorízala:

   ```powershell
   npm install -g @google/clasp
   clasp login
   ```

2. Desde esta carpeta, crea un proyecto independiente de Apps Script y sube los archivos:

   ```powershell
   clasp create "Ritual - Hábitos" --type standalone
   clasp push
   clasp open
   ```

   `clasp create` genera `.clasp.json` con el identificador de tu proyecto. Ese archivo está excluido de Git; no lo compartas ni lo agregues al repositorio.

3. En el editor de Apps Script, selecciona `setupSpreadsheet` y pulsa **Ejecutar**. Autoriza el acceso solicitado. La función crea una hoja privada con las pestañas `Habits` y `Entries`; el enlace de la hoja aparece en el resultado de la ejecución.

4. En Apps Script, elige **Implementar > Nueva implementación > Aplicación web**. Configura **Ejecutar como: yo** y **Quién tiene acceso: solo yo**. Implementa y abre la URL resultante en tus dispositivos con la misma cuenta de Google.

5. En el teléfono, abre esa URL en el navegador y usa la opción del navegador para agregarla a la pantalla de inicio.

No cambies el acceso a público: la hoja contiene tu historial personal. El ID de la hoja queda guardado en las propiedades del proyecto de Apps Script, no en el código fuente.

## Publicar una actualización

Después de cambiar el código, ejecuta `clasp push`. Para actualizar la aplicación web, ve a **Implementar > Gestionar implementaciones**, edita la implementación activa, selecciona una versión nueva y vuelve a implementar.
