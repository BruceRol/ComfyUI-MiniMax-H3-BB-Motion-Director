import ast
from pathlib import Path

AUDIO_NAMES = {
    "AUDIO_MODE_GENERATE",
    "AUDIO_MODE_SOURCE",
    "AUDIO_MODE_MUTE",
    "normalize_audio_mode",
    "resolve_audio_mode",
}


def _bound_names(tree: ast.AST) -> set[str]:
    bound = set()
    for node in ast.walk(tree):
        if isinstance(node, (ast.Import, ast.ImportFrom)):
            for alias in node.names:
                bound.add(alias.asname or alias.name.split(".")[0])
        elif isinstance(node, ast.Assign):
            for target in node.targets:
                if isinstance(target, ast.Name):
                    bound.add(target.id)
        elif isinstance(node, (ast.FunctionDef, ast.AsyncFunctionDef)):
            bound.add(node.name)
            for arg in node.args.args + node.args.kwonlyargs:
                bound.add(arg.arg)
    return bound


def test_audio_mode_names_are_bound_in_every_module_that_uses_them():
    # A kwarg default such as `audio_mode: str = AUDIO_MODE_GENERATE` is evaluated at import
    # time, so a module that uses an audio name must import or define it.
    missing = {}
    for path in sorted(Path("director").glob("*.py")) + sorted(Path("nodes").glob("*.py")):
        tree = ast.parse(path.read_text(encoding="utf-8"), filename=str(path))
        bound = _bound_names(tree)
        used = {
            node.id for node in ast.walk(tree)
            if isinstance(node, ast.Name) and node.id in AUDIO_NAMES
        }
        if used - bound:
            missing[str(path)] = sorted(used - bound)
    assert not missing, missing
