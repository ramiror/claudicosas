# Pasamanos

Libros y uniformes usados para la comunidad del colegio. La gente publica qué tiene o qué busca, y la app le muestra con quién coincide. Precio, entrega y charla van por WhatsApp.

Corre en **Google Apps Script** y guarda todo en una **Google Sheet**. Costo: $0.

## Cómo funciona

- **Entrar**: con el código de la comunidad (está en `Config`), el teléfono y el nombre (este último solo la primera vez). Para volver a entrar desde otro teléfono alcanza con el código y el mismo número. La sesión queda guardada en `localStorage`.
- **Comunidad cerrada, sin burocracia**: el código se pasa por Handing o por el grupo. Si se filtra, lo cambiás en la planilla, y la gente que ya entró sigue adentro. Si necesitás aprobación manual, poné `REQUIERE_APROBACION = si` y tildá `aprobado = si` en `Usuarios`. Con `bloqueado` sacás a alguien.
- **Teléfonos**: no aparecen en ningún listado. Solo los devuelve `apiContacto`, que deja registro en `Contactos` y tiene un tope diario (`MAX_CONTACTOS_DIA`).
- **Publicar**: la persona escribe como en el grupo ("tengo buzo talle 4 sin frisa con una manchita") y el parser (`src/Shared.gs`, regex, sin IA) arma ítems estructurados y avisa qué falta:
  - Libro: grado y materia obligatorios; título opcional, entre comillas.
  - Uniforme: prenda y talle obligatorios; la frisa también es obligatoria para buzo, pantalón y equipo de gimnasia.
  - Otro: una descripción.

  También se puede cargar con el formulario. Las materias y prendas nuevas que carga la gente entran al autocompletado y al parser.
- **Coincidencias**: oferta y búsqueda del mismo tipo con los mismos atributos clave. "Con o sin frisa" matchea con las dos.
- Las publicaciones vencen solas (`DIAS_VENCIMIENTO`) o con el botón "Ya está".

## Instalación (una vez)

1. Activá la Apps Script API en <https://script.google.com/home/usersettings>.
2. Instalá y logueate:
   ```bash
   cd pasamanos
   npm i
   npx clasp login
   npx clasp create --type webapp --title Pasamanos --rootDir src
   ```
   El último comando genera `.clasp.json`.
3. Subí el código: `npm run push`.
4. En el editor (`npx clasp open`), ejecutá `setup()` y aceptá los permisos. En el log aparecen la URL de la planilla y el código de la comunidad.
5. Primer deploy: `npx clasp deploy -d v1` y anotá el **deploymentId**. La URL pública es `https://script.google.com/macros/s/<deploymentId>/exec`.

## Releases sin copiar y pegar

- Desde tu máquina: `DEPLOYMENT_ID=... npm run deploy`. Actualiza **el mismo** deployment, así que la URL no cambia.
- Desde GitHub: `.github/workflows/pasamanos-deploy.yml` corre los tests y despliega cuando pusheás un tag `pasamanos-v*`. Necesita:
  - secret `CLASPRC_JSON`, con el contenido de `~/.clasprc.json`;
  - variables `SCRIPT_ID` y `DEPLOYMENT_ID`.

  ```bash
  git tag pasamanos-v1.1 && git push origin pasamanos-v1.1
  ```

## Desarrollo

```bash
npm test         # parser + backend contra una Sheet en memoria (tools/gas-mock.js)
npm run preview  # dist/preview.html: la UI real con datos de ejemplo, sin Google
```

`Shared.gs` es la única fuente de verdad del parser y del matching: corre en el servidor y se inyecta tal cual en el navegador (`sharedSource()`).

## Detalles

- **Banner de Google**: con cuentas personales, Apps Script muestra un banner arriba. Se puede embeber la URL `/exec` en un iframe desde Google Sites o GitHub Pages; el código ya permite iframes.
- **Safari / iOS** puede borrar el `localStorage` del iframe de Apps Script después de unos días sin uso. Volver a entrar es código + teléfono, así que no pasa nada grave.
- **Modelo de amenaza**: cualquiera que tenga el código y conozca el número de otra persona puede entrar como ella. Es el mismo nivel de exposición que hoy tiene el grupo de WhatsApp, donde todos ven todos los números. Si hace falta más, activá la aprobación manual.
- **Cuotas**: con unas 200 personas en diciembre, Apps Script y Sheets sobran. Las escrituras van con `LockService`.
