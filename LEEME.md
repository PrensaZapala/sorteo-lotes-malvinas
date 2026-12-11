# Sorteo de Lotes — Visualizador

Esta app muestra los resultados del sorteo sobre el plano del barrio. Funciona como PowerPoint: en la notebook queda el **panel de control** y en el proyector o la pantalla se ve la **proyección**.

El sorteo se sigue haciendo con números en papel. La app solo muestra los resultados: no sortea nada.

No hace falta instalar nada ni tener internet. Alcanza con Google Chrome o Microsoft Edge.

## Cómo usarla el día del sorteo

1. Conectar el proyector y poner Windows en modo **Extender** (`Win + P`, opción "Extender").
2. Abrir la app con doble clic en **`Iniciar Sorteo.bat`** (o en `index.html`).
3. En el panel tocar **📽 Abrir proyección**. Se abre una segunda ventana.
   - Arrastrarla al proyector y hacerle **doble clic** (o apretar `F`) para ponerla en pantalla completa.
   - Si el navegador pide permiso para "administrar ventanas", aceptarlo: así la ventana se abre directamente en la segunda pantalla.
   - Arriba a la derecha del panel tiene que aparecer **"Proyección conectada"** en verde.
4. Para sortear una manzana, elegirla en la lista de la izquierda, en el plano o en el selector. La proyección hace zoom sobre esa manzana.
5. Elegir el lote; la app ya propone el primero libre. Escribir el **N° que salió en el papel** y apretar **Enter**.
   - Antes de confirmar se ve el nombre de la persona.
   - La app avisa si el número no existe, si esa persona ya tiene lote o si el lote ya fue sorteado.
   - En la proyección aparece un cartel grande con el número y el nombre. Después el lote queda sombreado, con un tilde, el N° y el nombre.
   - El lote seleccionado pasa solo al siguiente libre.
6. **Vista general** vuelve a mostrar el barrio completo, con el avance de cada manzana.

Para corregir un error: en la pestaña **Resultados** (o tocando el lote) está el botón **Quitar**, y también **↶ Deshacer último**.

## Carga de datos (⚙ Configuración)

- **Padrón**: copiar en Excel las columnas *Número* y *Apellido y nombre* (opcionalmente una tercera con *DNI*), pegarlas en el cuadro y tocar "Reemplazar padrón". También se puede abrir un archivo CSV.
- **Plano**: "Cargar plano SVG…" (ver formato abajo). Queda guardado en el navegador.
- **Título, subtítulo y meta** (300 lotes), duración del cartel, panel de "Últimos sorteados", etc.
- **Respaldo**: "Descargar respaldo" baja un `.json` con todo y se puede restaurar en otra PC. Conviene bajarlo cada tanto durante el sorteo.
- **Resultados CSV**: genera la planilla final (se abre con Excel).

Todo se guarda solo en el navegador de esa PC. Si se cierra la ventana o se corta la luz, al volver a abrir sigue todo donde quedó. **No usar ventanas de incógnito.**

## Formato del plano SVG

La app reconoce cada lote por el **id** de su polígono en el SVG:

| Elemento | id | Ejemplo |
|---|---|---|
| Lote | `M<manzana>-L<lote>` | `M12-L05` |
| Lote comercial | `M<manzana>-L<lote>-C` | `M13-L07-C` |
| Contorno de manzana (opcional) | `M<manzana>` | `M12` |

- También se aceptan variantes como `M12_L5`, `Mz12-L5` o `Manzana12-Lote5`. Los ceros a la izquierda no importan.
- En lugar del sufijo `-C`, un lote se puede marcar como comercial con `class="comercial"` o `data-comercial="1"`.
- También vale usar atributos: `data-manzana="12" data-lote="5"`.
- Cada lote tiene que ser una figura cerrada (polilínea cerrada, `path`, `polygon` o `rect`).
- Todo lo demás (calles, textos, cotas) se muestra tal cual, como fondo.
- Si el plano ya trae escritos los números de lote, se puede desactivar "Dibujar los números de lote" en Configuración.

En Configuración, "⬇ Descargar SVG de ejemplo" baja el plano de prueba (531 lotes) para ver el formato.

> AutoCAD no exporta los nombres de los polígonos como ids. Con el SVG real se puede agregar una detección automática que tome el número de lote del texto que ya está dentro de cada polígono, así no hay que renombrar 531 elementos a mano.

## Archivos

```
index.html         Panel de control
proyeccion.html    Pantalla de proyección (se abre desde el panel)
Iniciar Sorteo.bat Abre el panel en Edge, en modo aplicación
css/, js/          Código de la app (sin dependencias externas)
```

Para ver solo cómo luce la proyección, sin el panel: `proyeccion.html?demo=7` (zoom a la manzana 7) o `proyeccion.html?demo=general`.
