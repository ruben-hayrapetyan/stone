import { mkdtemp, writeFile } from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'

/**
 * The Python half of pictures and tables under a block
 * (`@shared/display-protocol`): `stone_display.display()` sends a value as an
 * image, SVG or HTML the way Jupyter would show it, and `stone_matplotlib` is
 * a matplotlib backend whose `plt.show()` does the same with each figure. They
 * are written to a scratch folder once per run of the app and put on
 * PYTHONPATH for every block, so `import stone_display` works in a block and
 * matplotlib draws into the note without being told to.
 */

const STONE_DISPLAY = `"""Pictures and tables from Python into a Stone note: display(x) shows x under the block."""
import base64
import io
import sys

__all__ = ["display"]

_REPRS = (
    ("_repr_html_", "text/html"),
    ("_repr_svg_", "image/svg+xml"),
    ("_repr_png_", "image/png"),
    ("_repr_jpeg_", "image/jpeg"),
)


def _send(mime, data):
    if isinstance(data, str):
        data = data.encode("utf-8")
    sys.stdout.flush()
    sys.stdout.write("\\x1b]5379;stone;" + mime + ";" + base64.b64encode(data).decode("ascii") + "\\x07")
    sys.stdout.flush()


def _figure_png(figure):
    buffer = io.BytesIO()
    figure.savefig(buffer, format="png", bbox_inches="tight", dpi=110)
    return buffer.getvalue()


def rich(value):
    """Shows value as a picture or table when it can be one, and says whether it did."""
    if type(value).__module__.startswith("matplotlib") and hasattr(value, "savefig"):
        _send("image/png", _figure_png(value))
        return True
    for method, mime in _REPRS:
        make = getattr(value, method, None)
        if not callable(make) or isinstance(value, type):
            continue
        try:
            data = make()
        except Exception:
            continue
        if isinstance(data, tuple):
            data = data[0]
        if data is None:
            continue
        if mime in ("image/png", "image/jpeg") and isinstance(data, str):
            data = base64.b64decode(data)
        _send(mime, data)
        return True
    if type(value).__module__.startswith("PIL") and hasattr(value, "save"):
        buffer = io.BytesIO()
        value.save(buffer, format="PNG")
        _send("image/png", buffer.getvalue())
        return True
    return False


def display(*values):
    """Shows each value under the block: a picture or table when it has one, its text otherwise."""
    for value in values:
        if not rich(value):
            print(value if isinstance(value, str) else repr(value))


def show_open_figures():
    """Draws the figures a block left open, as a notebook does without plt.show()."""
    pyplot = sys.modules.get("matplotlib.pyplot")
    if pyplot is None:
        return
    for number in pyplot.get_fignums():
        _send("image/png", _figure_png(pyplot.figure(number)))
    pyplot.close("all")
`

const STONE_MATPLOTLIB = `"""A matplotlib backend that draws each figure shown under the block in Stone."""
from matplotlib._pylab_helpers import Gcf
from matplotlib.backend_bases import FigureManagerBase, _Backend
from matplotlib.backends.backend_agg import FigureCanvasAgg

from stone_display import _figure_png, _send


class FigureManagerStone(FigureManagerBase):
    def show(self, *args, **kwargs):
        _send("image/png", _figure_png(self.canvas.figure))


# Newer matplotlib makes each figure's manager from its canvas class, so the canvas names it.
class FigureCanvasStone(FigureCanvasAgg):
    manager_class = FigureManagerStone


@_Backend.export
class _BackendStone(_Backend):
    FigureCanvas = FigureCanvasStone
    FigureManager = FigureManagerStone

    @classmethod
    def show(cls, *args, **kwargs):
        for manager in Gcf.get_all_fig_managers():
            _send("image/png", _figure_png(manager.canvas.figure))
        Gcf.destroy_all()
`

/**
 * What a Python block run on its own runs through, so that it gets what a notebook block has (decision 644):
 * `display()` without an import, and the figures it leaves open drawn under it when it ends, failed or not. The block
 * runs as `__main__` from its own file, and an error names its lines only, as Python running the file would.
 */
const STONE_RUN = `import builtins
import runpy
import sys
import traceback

try:
    from stone_display import display, show_open_figures
except Exception:
    display, show_open_figures = print, (lambda: None)

builtins.display = display


def _draw_open_figures():
    try:
        show_open_figures()
    except Exception as error:
        traceback.print_exception(type(error), error, error.__traceback__)


def run(block):
    try:
        runpy.run_path(block, run_name="__main__")
    except SystemExit:
        _draw_open_figures()
        raise
    except BaseException as error:
        frames = error.__traceback__
        while frames is not None and frames.tb_frame.f_code.co_filename != block:
            frames = frames.tb_next
        traceback.print_exception(type(error), error, frames)
        _draw_open_figures()
        sys.exit(1)
    _draw_open_figures()
`

let written: Promise<string> | null = null

/** The folder holding the helpers, written on first use. */
export function pythonHelpersDir(): Promise<string> {
  written ??= (async () => {
    const dir = await mkdtemp(path.join(os.tmpdir(), 'stone-python-'))
    await writeFile(path.join(dir, 'stone_display.py'), STONE_DISPLAY, 'utf8')
    await writeFile(path.join(dir, 'stone_matplotlib.py'), STONE_MATPLOTLIB, 'utf8')
    await writeFile(path.join(dir, 'stone_run.py'), STONE_RUN, 'utf8')
    return dir
  })()
  return written
}

/** The file to run for the Python block written to `file`: one beside it that runs it through `stone_run`. */
export async function pythonRunnerFor(file: string): Promise<string> {
  const runner = path.join(path.dirname(file), 'stone_main.py')
  await writeFile(runner, `import stone_run\nstone_run.run(${JSON.stringify(file)})\n`, 'utf8')
  return runner
}

/** What a block's environment needs for the helpers: them on the path, and matplotlib drawing through them unless told otherwise. */
export async function displayEnv(env: NodeJS.ProcessEnv): Promise<Record<string, string>> {
  const dir = await pythonHelpersDir()
  return {
    PYTHONPATH: env.PYTHONPATH ? `${dir}${path.delimiter}${env.PYTHONPATH}` : dir,
    MPLBACKEND: env.MPLBACKEND ?? 'module://stone_matplotlib'
  }
}
