"""Read the expected version and cache from the candidate's static source."""
import re


def release_assets(root):
    def read_constant(path, name):
        source = (root / path).read_text(encoding='utf-8')
        match = re.search(rf'(?m)^\s*(?:export )?const {name}\s*=\s*["\']([^"\']+)["\']', source)
        if not match:
            raise AssertionError(f'{path} must declare {name}')
        return match[1]

    return read_constant('js/core.js', 'APP_VERSION'), read_constant('sw.js', 'CACHE')
