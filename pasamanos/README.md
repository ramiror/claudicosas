# Pasamanos

Libros y uniformes usados para la comunidad del colegio. La gente publica qué tiene o qué busca, y la app le muestra con quién coincide. Precio, entrega y charla van por WhatsApp.

Corre en **Google Apps Script** y guarda todo en una **Google Sheet**. Costo: $0.

## Cómo funciona

- **Entrar**: con el código de la comunidad (está en `Config`), el teléfono y el nombre (este último solo la primera vez). Para volver a entrar desde otro teléfono alcanza con el código y el mismo número. La sesión queda guardada en `localStorage`.
- **Comunidad cerrada, sin burocracia**: el código se pasa por Handing o por el grupo. Si se filtra, lo cambiás en la planilla, y la gente que ya entró sigue adentro. Si necesitás aprobación manual, poné `REQUIERE_APROBACION = si` y tildá `aprobado = si` en `Usuarios`. Con `bloqueado` sacás a alguien.
- **Teléfonos**: no aparecen en ningún listado. Solo los devuelve `apiContacto`, que deja registro en `Contactos` y tiene un tope diario (`MAX_CONTACTOS_DIA`).
- **Publicar**: la persona escribe como en el grupo ("tengo buzo talle 4 sin frisa con una manchita") y el parser (`src/Shared.gs`, regex, sin IA) arma ítems estructurados y avisa qué falta:
  - Libro: grado y título. La materia no se muestra: "libro de mate" queda con título "Matemática", y para coincidencias la materia se deduce del título (columna interna `materia`). El título puede ir entre comillas; si no, lo que sobra del texto se toma como título.
  - Uniforme: prenda y talle obligatorios (`talle 4`, `t4`, `t.4`, `talla M`).
    - Tela: con frisa, sin frisa, polar, plush o liviano/verano. Es obligatoria para buzo, pantalón y equipo de gimnasia.
    - House, opcional: Kerry, Westmeath, Donegal o Longford. Están en `HOUSES` de `src/Shared.gs`.
  - Otro: una descripción.

  El texto queda en la caja. Si lo corregís y volvés a tocar "Revisar", los renglones que no cambiaron conservan lo que ya completaste a mano. También se puede cargar con el formulario. Las materias y prendas nuevas que carga la gente entran al autocompletado y al parser.
- **ISBN y catálogo de la comunidad**: el ISBN es opcional. Se puede escribir en el texto ("tengo 978-950-…"), tipear en el formulario o escanear. La primera persona que publica un ISBN carga título, materia y grado en la pestaña `Libros`; a las siguientes se les completa solo. Si nadie lo cargó todavía, se busca el título en Google Books (gratis, sin clave, con caché de 6 h). En `Libros` gana el primero que carga; para corregir algo, se edita la planilla a mano.
- **Escáner**: se saca una foto del código de barras (`<input capture>`, que abre la cámara nativa) y se lee con `BarcodeDetector` si el navegador lo trae (Chrome en Android) o con ZXing, que se baja de jsDelivr solo la primera vez que alguien escanea (unos 100 KB). No hay video en vivo porque el iframe de Apps Script no da permiso de cámara. Si la foto sale mal, se tipea el número, que está arriba del código de barras.
- **Precio (obligatorio en ofertas; en búsquedas no va)**: en el texto se entiende "$5.000", "a 5000", "5 lucas", "7k", "3500 pesos" y "gratis" o "regalo". En el formulario va solo el número o "gratis". Se muestra como "$ 5.000" o "Gratis" y no afecta las coincidencias. Se guarda en la columna `precio`: 0 = gratis. Las ofertas viejas sin precio se siguen viendo, pero al editarlas lo piden.
- **Fotos (opcional, hasta 3 por ítem)**: el celular la achica (~150 KB la grande, ~15 KB la miniatura) y se guarda en tu Google Drive, en la carpeta `Pasamanos - fotos`, **privada**. Solo la sirve la app a gente logueada (`apiFotos`), nunca hay un link público. En la lista se ve la primera con un "+2"; al tocarla se abre una galería que se desliza de costado. Se guardan en la columna `foto` separadas por coma (las publicaciones viejas con una sola siguen andando). Tope diario configurable en `MAX_FOTOS_DIA` (cuenta fotos, no publicaciones).
- **Coincidencias**: oferta y búsqueda del mismo tipo con los mismos atributos clave. "Con o sin frisa" matchea con las dos. En libros, si los dos tienen ISBN, matchea por ISBN; si no, por grado y además por título (uno contenido en el otro) o por la materia deducida del título ("Matemática en acción 4" coincide con "libro de mate").
- Las publicaciones vencen solas (`DIAS_VENCIMIENTO`) o con el botón "Entregado" o "Conseguido", según si lo ofrecías o lo buscabas.
- **Editar**: en "Lo mío" cada publicación activa tiene "Editar" (mismo formulario y validaciones; sirve para agregar la foto después). Conserva la fecha original.
- **Salir de este teléfono**: invalida la sesión también en el servidor.
- **Ocultar**: si una coincidencia no te sirve, la ocultás (solo esa publicación o todo lo de esa persona). Es solo para tu vista, se guarda en la pestaña `Ocultos` y se deshace desde "Lo mío".

## Instalación (una vez)

1. Activá la Apps Script API en <https://script.google.com/home/usersettings>.
2. Instalá y logueate:
   ```bash
   cd pasamanos
   npm ci
   npx clasp login
   npx clasp create-script --type webapp --title Pasamanos --rootDir src
   ```
   El último comando genera `.clasp.json`.
3. Subí el código: `npm run push`.
4. En el editor (`npx clasp open-script`), ejecutá `setup()` y aceptá los permisos. En el log aparecen la URL de la planilla y el código de la comunidad.
5. Primer deploy: `npx clasp create-deployment -d v1` y anotá el **deploymentId**. La URL pública es `https://script.google.com/macros/s/<deploymentId>/exec`.

### Actualizar una instalación existente

La planilla se migra sola: crea las pestañas y columnas que falten. Si la versión nueva usa un permiso nuevo (Google Books usa `UrlFetchApp`; las fotos, `DriveApp`), abrí el editor y corré cualquier función, por ejemplo `setup`, para aceptarlo. Si no, la app falla hasta que lo aceptes.

## Releases sin copiar y pegar

- Desde tu máquina: `DEPLOYMENT_ID=... npm run deploy`. Actualiza **el mismo** deployment, así que la URL no cambia.
- Desde GitHub: `.github/workflows/pasamanos-deploy.yml` corre los tests y despliega cuando pusheás un tag `pasamanos-v*`. Necesita:
  - secret `CLASPRC_JSON`, con el contenido de `~/.clasprc.json`;
  - variables `SCRIPT_ID` y `DEPLOYMENT_ID`.

  ```bash
  git tag pasamanos-v1.1 && git push origin pasamanos-v1.1
  ```

## URL corta y sin el cartel de Google

`web/index.html` es una página que muestra la app adentro de un iframe. El workflow `pasamanos-pages` la publica gratis en GitHub Pages: `https://ramiror.github.io/claudicosas/`.

1. En Settings → Pages, elegí Source = **GitHub Actions**.
2. En Settings → Secrets and variables → Actions → Variables, creá `PASAMANOS_EXEC_URL` con la URL `/exec` del deploy.
3. Corré el workflow `pasamanos-pages` (Actions → Run workflow).

Si querés algo más corto todavía: un alias gratis en is.gd o tinyurl que apunte a esa URL, o un repo público llamado `pasamanos`, que queda en `ramiror.github.io/pasamanos`.

Que el iframe esconda el cartel de "creado por un usuario de Apps Script" no está garantizado: hay que verificarlo con el deploy real.

## Desarrollo

```bash
npm test         # parser + backend contra una Sheet en memoria (tools/gas-mock.js)
npm run preview  # dist/preview.html: la UI real con datos de ejemplo, sin Google
# Escáner offline: ZXING_LOCAL=node_modules/@zxing/library/umd/index.min.js npm run preview
```

`Shared.gs` es la única fuente de verdad del parser y del matching: corre en el servidor y se inyecta tal cual en el navegador (`sharedSource()`).

## Detalles

- **Banner de Google**: con cuentas personales, Apps Script muestra un banner arriba. Se puede embeber la URL `/exec` en un iframe desde Google Sites o GitHub Pages; el código ya permite iframes.
- **Safari / iOS** puede borrar el `localStorage` del iframe de Apps Script después de unos días sin uso. Volver a entrar es código + teléfono, así que no pasa nada grave.
- **Modelo de amenaza**: cualquiera que tenga el código y conozca el número de otra persona puede entrar como ella. Es el mismo nivel de exposición que hoy tiene el grupo de WhatsApp, donde todos ven todos los números. Si hace falta más, activá la aprobación manual.
- **Cuotas**: con unas 200 personas en diciembre, Apps Script y Sheets sobran. Las escrituras van con `LockService`.
