"""Generate or publish the gallery's dated, read-only favorites snapshot."""

import argparse
import base64
import json
import os
import re
import subprocess
from datetime import datetime, timedelta, timezone
from pathlib import Path
from urllib.error import HTTPError, URLError
from urllib.request import Request, urlopen


ROOT = Path(__file__).resolve().parent.parent
REPOSITORY = 'cxy0714/menswear-gallery'
OWNER = REPOSITORY.split('/')[0]
MARKER = 'menswear-gallery-info.json'
GIST_ID_ENV = 'MENSWEAR_SNAPSHOT_GIST_ID'
DEVICE_FILE = re.compile(r'menswear-gallery-[0-9a-f]{24}\.json', re.I)
SNAPSHOT = 'favorites-snapshot.js'
SHANGHAI = timezone(timedelta(hours=8))


def github(path, payload=None, paginate=False):
    args = ['gh', 'api']
    if paginate:
        args += ['--paginate', '--slurp']
    if payload is not None:
        args += ['-X', 'PUT', '--input', '-']
    result = subprocess.run(
        [*args, path], input=json.dumps(payload) if payload is not None else None,
        capture_output=True, encoding='utf-8', timeout=60, check=False,
    )
    if result.returncode:
        status = re.search(r'HTTP (\d{3})', result.stderr)
        detail = f' (HTTP {status[1]})' if status else ''
        raise RuntimeError(f'GitHub API request failed{detail}. Check GitHub CLI authentication.')
    return json.loads(result.stdout)


def remote_file(name):
    response = github(f'repos/{REPOSITORY}/contents/{name}?ref=main')
    return base64.b64decode(response['content']).decode('utf-8'), response['sha']


def read_data(text, assignment):
    prefix = f'window.{assignment} = '
    _, separator, data = text.partition(prefix)
    if not separator:
        raise ValueError(f'Cannot locate {assignment} in the public catalog.')
    return json.loads(data.strip().removesuffix(';'))


def public_ids(catalog, published):
    ids = set()
    for series in catalog:
        series_id = series['id']
        ids.add(f'series:{series_id}')
        ids.update(f'photo:{path}' for path, _, _ in series['photos'])
        gallery = published['galleries'].get(series_id)
        if gallery:
            ids.update(f"photo:online/{series_id}/{photo['id']}"
                       for photo in gallery['photos'] if not photo.get('path'))
        elif series_id in published['covers']:
            ids.add(f'photo:online-cover/{series_id}')
    return ids


def find_gallery_gist():
    pages = github('gists?per_page=100', paginate=True)
    candidates = [gist['id'] for page in pages for gist in page
                  if gist['public'] is False and gist.get('owner', {}).get('login') == OWNER
                  and MARKER in gist['files']]
    if len(candidates) != 1:
        raise RuntimeError(f'Expected one unlisted gallery Gist for {OWNER}; found {len(candidates)}.')
    return github(f'gists/{candidates[0]}')


def read_configured_gist():
    gist_id = os.environ.get(GIST_ID_ENV, '').strip()
    if not re.fullmatch(r'[0-9a-f]{32}', gist_id, re.I):
        raise RuntimeError(f'Configure {GIST_ID_ENV} with the gallery Gist ID.')
    # Unlisted Gists can be read by ID. The workflow only needs the locator.
    request = Request(f'https://api.github.com/gists/{gist_id}', headers={
        'Accept': 'application/vnd.github+json',
        'User-Agent': 'menswear-gallery-snapshot',
        'X-GitHub-Api-Version': '2022-11-28',
    })
    try:
        with urlopen(request, timeout=25) as response:
            return json.load(response)
    except HTTPError as error:
        raise RuntimeError(f'Cannot read the configured gallery Gist (HTTP {error.code}).') from None
    except (URLError, TimeoutError):
        raise RuntimeError('Cannot connect to GitHub to read the gallery Gist.') from None


def read_favorites(gist=None):
    if gist is None:
        gist = find_gallery_gist()
    if gist['public'] is not False or gist.get('owner', {}).get('login') != OWNER or gist.get('truncated'):
        raise RuntimeError('The gallery Gist could not be verified as complete and unlisted.')
    marker = json.loads(gist['files'][MARKER]['content'])
    if marker != {'version': 1, 'purpose': 'menswear-gallery'}:
        raise RuntimeError('The gallery Gist format is not recognized.')

    latest = {}
    sources = 0
    for name, file in gist['files'].items():
        if not DEVICE_FILE.fullmatch(name):
            continue
        if file.get('truncated'):
            raise RuntimeError('A favorites file was truncated. Keep the previous snapshot.')
        data = json.loads(file['content'])
        if data['version'] != 1:
            raise RuntimeError('A favorites file uses an unsupported format.')
        sources += 1
        for key, item in data['records'].items():
            if (type(item['saved']) is not bool or type(item['time']) is not int
                    or not 0 < item['time'] < 2**53 or not re.fullmatch(r'[0-9a-f]{24}', item['device'], re.I)):
                raise RuntimeError('A favorites file contains an invalid record.')
            order = (item['time'], item['device'])
            if key not in latest or order > latest[key][0]:
                latest[key] = (order, item['saved'])
    if not sources:
        raise RuntimeError('No synchronized favorites files were found. Keep the previous snapshot.')
    return {key for key, (_, saved) in latest.items() if saved}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--publish', action='store_true', help='Update only the public snapshot on main.')
    parser.add_argument('--use-gist-env', action='store_true', help=f'Read the Gist ID from {GIST_ID_ENV}.')
    args = parser.parse_args()

    def read(name):
        return remote_file(name)[0] if args.publish else (ROOT / name).read_text(encoding='utf-8')

    catalog = read_data(read('catalog.js'), 'MENSWEAR_CATALOG')
    published = read_data(read('public-photos.js'), 'MENSWEAR_PUBLIC_PHOTOS')
    gist = read_configured_gist() if args.use_gist_env else None
    favorites = sorted(read_favorites(gist) & public_ids(catalog, published))
    as_of = datetime.now(SHANGHAI).date().isoformat()
    data = json.dumps({'asOf': as_of, 'favorites': favorites}, ensure_ascii=False, indent=2)
    snapshot = f'// Generated by scripts/publish_favorite_snapshot.py.\nwindow.MENSWEAR_PUBLIC_FAVORITES = {data};\n'

    if args.publish:
        previous, sha = remote_file(SNAPSHOT)
        if previous == snapshot:
            print(f'Snapshot already current for {as_of}: {len(favorites)} favorites.')
            return
        result = github(f'repos/{REPOSITORY}/contents/{SNAPSHOT}', {
            'message': f'Refresh public favorites snapshot ({as_of})',
            'branch': 'main',
            'sha': sha,
            'content': base64.b64encode(snapshot.encode('utf-8')).decode('ascii'),
        })
        print(f'Published {len(favorites)} favorites for {as_of} in commit {result["commit"]["sha"]}.')
    else:
        (ROOT / SNAPSHOT).write_text(snapshot, encoding='utf-8', newline='\n')
        print(f'Generated {len(favorites)} favorites for {as_of}.')


if __name__ == '__main__':
    main()
