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
- **Escáner**: un toque y se abre la cámara **en vivo**; apuntás al código y se lee solo. Usa `BarcodeDetector` si el navegador lo trae (Chrome en Android) o ZXing, que se baja de jsDelivr solo la primera vez que alguien escanea (unos 100 KB). Si no hay permiso de cámara, o la app se abre desde la URL `/exec` de Apps Script (cuyo iframe no deja usar la cámara), queda el plan B: sacar una foto del código (`<input capture>`). Y si nada engancha, se tipea el número, que está arriba del código de barras.
- **Precio (obligatorio en ofertas; en búsquedas no va)**: en el texto se entiende "$5.000", "a 5000", "5 lucas", "7k", "3500 pesos" y "gratis" o "regalo". En el formulario va solo el número o "gratis". Se muestra como "$ 5.000" o "Gratis" y no afecta las coincidencias. Se guarda en la columna `precio`: 0 = gratis. Las ofertas viejas sin precio se siguen viendo, pero al editarlas lo piden.
- **Fotos (opcional, hasta 3 por ítem)**: el celular la achica (~150 KB la grande, ~15 KB la miniatura) y se guarda en tu Google Drive, en la carpeta `Pasamanos - fotos`, **privada**. Solo la sirve la app a gente logueada (`apiFotos`), nunca hay un link público. En la lista se ve la primera con un "+2"; al tocarla se abre una galería que se desliza de costado. Se guardan en la columna `foto` separadas por coma (las publicaciones viejas con una sola siguen andando). Tope diario configurable en `MAX_FOTOS_DIA` (cuenta fotos, no publicaciones).
- **Coincidencias**: oferta y búsqueda del mismo tipo con los mismos atributos clave. "Con o sin frisa" matchea con las dos. En libros, si los dos tienen ISBN, matchea por ISBN; si no, por grado y además por título (uno contenido en el otro) o por la materia deducida del título ("Matemática en acción 4" coincide con "libro de mate").
- Las publicaciones vencen solas (`DIAS_VENCIMIENTO`) o con el botón "Entregado" o "Conseguido", según si lo ofrecías o lo buscabas.
- **Todo lo de Pepita**: tocando el nombre de alguien en cualquier publicación se abre Explorar con todo lo suyo, lo que ofrece y lo que busca (✕ para volver). Al contactarla, el cartel lista lo demás que ofrece (o busca) y se puede tildar para mandar **un solo WhatsApp** con todo y sus precios. Cuenta como un contacto.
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

**Flujo de ramas**: los cambios nuevos se pushean a `horno`, que no publica nada. `main` es producción: cada push a `main` que toque `src/` o `web/` publica GitHub Pages. Para sacar lo que está en el horno:

```bash
npm run release   # tools/release.sh
```

Trae `horno`, deploya Apps Script desde ahí (tests + clasp) y **recién después** adelanta `main` y lo pushea. Así el backend siempre sale antes que el frontend. Si el deploy falla, `main` no se toca. Necesita el árbol limpio y el ID del deployment (abajo).

- Desde tu máquina: `npm run deploy` (`tools/deploy.sh`): corre los tests, hace `clasp push` y actualiza **el mismo** deployment, así que la URL no cambia. El ID lo toma de `$DEPLOYMENT_ID` o, si no está, del archivo `.deploy.id` (gitignoreado; vale el ID solo o la URL `/exec` entera). Sin ID, corta antes de tocar nada.
- Desde GitHub: `.github/workflows/pasamanos-deploy.yml` corre los tests y despliega cuando pusheás un tag `pasamanos-v*`. Necesita:
  - secret `CLASPRC_JSON`, con el contenido de `~/.clasprc.json`;
  - variables `SCRIPT_ID` y `DEPLOYMENT_ID`.

  ```bash
  git tag pasamanos-v1.1 && git push origin pasamanos-v1.1
  ```

## Frontend en GitHub Pages (sin iframe, sin cartel de Google)

La app que usa la gente vive en GitHub Pages: `https://stlukesnd.github.io/pasamanos/` (repo `stlukesnd/pasamanos`; antes `ramiror.github.io/claudicosas`). Es la misma UI de `src/`, armada por `tools/build-web.js`, y le habla a Apps Script con `fetch` a `doPost`, que funciona como API JSON. Así no hay iframe de Google, no aparece el cartel de "creado por un usuario de Apps Script", la cámara funciona en vivo y se puede agregar a la pantalla de inicio con ícono propio (`web/manifest.webmanifest`).

- `doPost` recibe `{"fn": "apiDatos", "args": [...]}` como `text/plain`, para que el navegador no haga el preflight CORS, que Apps Script no contesta. Devuelve `{"ok": ...}` o `{"error": "..."}`. Solo atiende las funciones `api*` de la lista blanca `API_()`.
- La URL `/exec` sigue sirviendo la app vieja (`doGet` + `google.script.run`) como respaldo. El escáner ahí usa foto.

Configuración (una vez):

1. En Settings → Pages, elegí Source = **GitHub Actions**.
2. En Settings → Secrets and variables → Actions → Variables, creá `PASAMANOS_EXEC_URL` con la URL `/exec` del deploy.
3. El workflow `pasamanos-pages` corre solo con cada push a `main` que cambie `src/` o `web/`. También se puede correr a mano (Actions → Run workflow).

**Orden al publicar cambios del backend**: primero el release de Apps Script (tag `pasamanos-v*`), después Pages. Si el frontend nuevo le pega a un script viejo, la app avisa "el servidor respondió algo raro" hasta que salga el release.

Para probar local: `EXEC_URL=https://script.google.com/macros/s/<id>/exec node tools/build-web.js` arma `dist/web/`.

## Desarrollo

```bash
npm test         # parser + backend contra una Sheet en memoria (tools/gas-mock.js)
npm run preview  # dist/preview.html: la UI real con datos de ejemplo, sin Google
npm run abrir    # abre la app en el navegador: [web|exec|preview] (default: web)
# Escáner offline: ZXING_LOCAL=node_modules/@zxing/library/umd/index.min.js npm run preview
```

`Shared.gs` es la única fuente de verdad del parser y del matching: corre en el servidor y se inyecta tal cual en el navegador (`sharedSource()` en Apps Script, `tools/render.js` en Pages y en la vista previa).

## Detalles

- **Safari / iOS** puede borrar el `localStorage` después de unos días sin uso (menos si la agregan a la pantalla de inicio). Volver a entrar es código + teléfono, así que no pasa nada grave.
- **Modelo de amenaza**: con el PIN apagado (default), cualquiera que tenga el código y conozca el número de otra persona puede entrar como ella. Es el mismo nivel de exposición que hoy tiene el grupo de WhatsApp, donde todos ven todos los números. Para subir la vara: el PIN (abajo) y/o la aprobación manual.
- **PIN (feature flag)**: en la pestaña Config, `PIN_REQUERIDO` = `si`. Desde ese momento:
  - quien no tiene PIN, en su próxima acción ve "Elegí un PIN" (4 a 6 números, sin los obvios tipo 1111 o 1234) y la app sigue con lo que estaba haciendo. Aplica también a sesiones abiertas y a registros nuevos;
  - entrar desde otro celu pide el PIN. Después de 5 errores, ese número queda bloqueado 15 minutos;
  - una página vieja sin recargar muestra "Ahora la app pide un PIN. Recargá la página para crearlo.".

  En la columna `pin` de Usuarios se guarda un hash con una clave secreta del script (`PIN_PEPPER`, en Propiedades del script), nunca el PIN. **PIN olvidado**: borrá esa celda y la persona elige uno nuevo al entrar. Apagar el flag no borra nada: los PIN quedan guardados y vuelven a valer si lo prendés de nuevo. La clave aparece sola en Config (en `no`) con la migración de la planilla.
- **Cuotas**: con unas 200 personas en diciembre, Apps Script y Sheets sobran. Las escrituras van con `LockService`.
