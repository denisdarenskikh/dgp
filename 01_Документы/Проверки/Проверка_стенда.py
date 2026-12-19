"""ИС ИЦМ 8.1. Сквозная проверка распакованного учебного комплекта.

Запуск: python Проверка_стенда.py
Нужен Python 3.10+. При наличии Node.js проверяется также рейтинг средствами
клиента. Все операции с заявками и SQLite происходят во временной копии стенда.
"""
from __future__ import annotations

import contextlib
import io
import json
import os
import re
import shutil
import subprocess
import sys
import tempfile
import threading
import zipfile
from http.cookiejar import CookieJar
from pathlib import Path
from urllib.error import HTTPError
from urllib.request import HTTPCookieProcessor, ProxyHandler, Request, build_opener

ROOT = Path(__file__).resolve().parents[2]
FIRST = 'Оператор реестра'
SECOND = 'Акимова Анна'
LEAD = 'Яковлев Иван'
OFFICE = 'Направить в проектный офис'
RSO = 'Вернуть в РСО'
FOLDERS = {OFFICE: 'Проектный_офис', RSO: 'Возврат_в_РСО'}
MISSING = 'добавьте папку с ксио с соответствующим идентификатором'
SCHOOL = '01_Школа.zip'
LIBRARY = '02_Библиотека.zip'
PREFIX = '77:01:0001001:'


def check(ok, description):
    if not ok:
        raise ValueError(description)


class Client:
    def __init__(self, origin):
        self.origin = origin
        self.session = build_opener(ProxyHandler({}), HTTPCookieProcessor(CookieJar()))

    def api(self, path, body=None, status=200):
        data = None if body is None else json.dumps(body).encode()
        query = Request(self.origin + '/api/' + path, data=data, headers={
            'Origin': self.origin, 'Content-Type': 'application/json', 'X-DGP': '1',
        })
        try:
            response = self.session.open(query, timeout=15)
        except HTTPError as error:
            response = error
        with response:
            raw = response.read()
            if response.status != status:
                raise RuntimeError(f'{path}: HTTP {response.status}, {raw.decode("utf-8", "replace")[:400]}')
            return json.loads(raw) if response.headers.get_content_type() == 'application/json' else raw

    def change(self, case, op, **extra):
        return self.api('case', dict(op=op, num=case['num'], rev=case['rev'], **extra))

    def case(self, number):
        return next(c for c in self.api('state')['cases'] if c['num'] == number)

    def download_ksio(self, case, version, status=200):
        return self.api('ksio-archive', dict(num=case['num'], rev=case['rev'],
                                            geoVersion=version, index=0), status=status)


@contextlib.contextmanager
def serve(args, cwd):
    process = subprocess.Popen([sys.executable, '-B', '-u', *args], cwd=cwd,
                               env=dict(os.environ, PYTHONUTF8='1', PYTHONDONTWRITEBYTECODE='1'),
                               stdout=subprocess.PIPE, stderr=subprocess.STDOUT,
                               encoding='utf-8', errors='replace')
    try:
        # Используется только адрес нового процесса на свободном порту.
        timer = threading.Timer(25, process.kill)
        timer.start()
        lines = []
        try:
            for line in process.stdout:
                line = line.strip()
                if re.fullmatch(r'http://127\.0\.0\.1:[1-9]\d*', line):
                    origin = line
                    break
                lines.append(line)
            else:
                raise RuntimeError('Стенд не запустился. ' + ' '.join(lines[-5:]))
        finally:
            timer.cancel()
        yield Client(origin)
    finally:
        if process.poll() is None:
            process.terminate()
            try:
                process.wait(timeout=5)
            except subprocess.TimeoutExpired:
                process.kill()
                process.wait()
        process.stdout.close()


def load_catalog(client, root, filename, endpoint, expected):
    # Учебные GeoJSON без дубликатов; передаём те же атрибуты, что интерфейс.
    source = json.loads((root / 'GeoJSON' / filename).read_text(encoding='utf-8-sig'))
    rows = []
    for feature in source['features']:
        props = feature['properties']
        row = dict(cad=str(props['cadnumber']))
        if endpoint == 'catalog':
            row.update(act=props['shortNameKsio'], file=filename)
        rows.append(row)
    result = client.api(endpoint, dict(op='upload', version=client.api(endpoint)['meta']['version'],
                                       title=filename, files=1, rows=rows))
    check(result['meta']['count'] == expected, 'Неверное количество записей в ' + filename)
    return result['meta']['version']


def verify_zip(data, folder):
    want = {p.relative_to(folder).as_posix():p.read_bytes() for p in folder.rglob('*') if p.is_file()}
    with zipfile.ZipFile(io.BytesIO(data)) as archive:
        got = {p.filename:archive.read(p) for p in archive.infolist() if not p.is_dir()}
        check(got == want and got['Листы/Выписка.pdf'].startswith(b'%PDF-'),
              'Содержимое ZIP отличается от материалов выбранного КСИО')


def save_result(client, case, route, fields, refs, issue=True):
    if issue:
        case = client.change(case, 'issue', fields=fields)
    done = client.change(case, 'finish', route=route, fields=fields)
    target = Path(done['outputPath'])
    destination = Path(client.api('state')['destinations'][route])
    check(target.is_absolute() and target.parent == destination and target.suffix == '.html',
          'В результате операции указан неверный путь')
    content = target.read_bytes()
    text = content.decode('utf-8')
    heading = 'ЗАКЛЮЧЕНИЕ' if issue else 'УВЕДОМЛЕНИЕ'
    for value in (case['object'], case['incoming'], case['resource'], fields['result'],
                  LEAD, '<h1>' + heading + '</h1>'):
        check(value in text, 'Отсутствует значение в печатной форме: ' + value)
    refs[Path(FOLDERS[route]) / target.name] = content
    return done


def check_ranking(root, package, state):
    people = [name for name in state['staff'] if state['roles'][name] == 'Оператор']
    check(set(people) == {FIRST, SECOND, LEAD}, 'Неверный состав участников рейтинга')
    counts = {p:sum(c['employee'] == p and c['end'] is not None for c in state['cases']) for p in people}
    check(counts == {FIRST:0, SECOND:0, LEAD:2}, 'Проверки не дали результат 2/0/0')
    node = shutil.which('node')
    if not node:
        print('Счётчики по реестру: 2/0/0. Сортировка и CSV из JavaScript пропущены: Node.js не найден.')
        return
    js = root / 'проверка_рейтинга.cjs'
    with zipfile.ZipFile(package) as archive:
        sources = [archive.read(f'src/{name}.js').decode() for name in ('core','metrics')]
    sources.append("""
const sample = JSON.parse(require('node:fs').readFileSync(0, 'utf8'));
const people = rankedStaff(sample.cases, 'volume', sample.staff);
const csv = rankingCSV(people, 'volume', initialPeriod(), sample.serverTime).slice(1);
process.stdout.write(JSON.stringify({
  table:people.map(p=>[p.name,p.done.length,p.rank]),
  csv:csv.map(row=>[row[1],row[5],row[0]])
}));
""")
    js.write_text('\n'.join(sources), encoding='utf-8')
    result = subprocess.run([node, str(js)], input=json.dumps(state), encoding='utf-8',
                            capture_output=True, check=True, timeout=20)
    output = json.loads(result.stdout)
    expected = [[LEAD,2,1], [SECOND,0,None], [FIRST,0,None]]
    check(output['table'] == expected and output['csv'] == [[n,c,r or ''] for n,c,r in expected],
          'Порядок или места в таблице и CSV расходятся со сценарием')
    print('Рейтинг и CSV из JavaScript программы: Яковлев Иван — 2, место 1; Акимова Анна и Оператор реестра — 0, без места.')


def fields(school):
    digits = ('101', '102', '103') if school else ('105',)
    return dict(incoming='ТС-18/26' if school else 'ТС-19/26',
                object='Школа (учебный пример)' if school else 'Библиотека (учебный пример)',
                applicant='Учебный центр' if school else 'Учебная библиотечная сеть',
                address='ул. Учебная, уч. ' + ('1' if school else '2'),
                cads=[PREFIX + digit for digit in digits])


def conclusion(school):
    return dict(kind='Ручной', basis='Учебная заявка и выписка из материалов КСИО',
                border='Входит в границы КСИО',
                result='Установлено соответствие КСИО' if school else 'Установлено несоответствие КСИО',
                sheets='1', note=(
                    'Учебные значения совпадают: 0,850 Гкал/ч, ТК-Ш/1.' if school else
                    'Учебная заявка: 0,420 Гкал/ч. КСИО: 0,350 Гкал/ч. Разница: 0,070 Гкал/ч. ТК-Б/2.'))


def run_test():
    refs = {}
    fixtures = ROOT / '05_Примеры'
    program = ROOT / '02_Программа' / 'DGP_v8_1.zip'
    with tempfile.TemporaryDirectory(prefix='dgp81-') as name:
        temp = Path(name).resolve()
        sample = temp / '05_Примеры'
        sample.mkdir()
        shutil.copy2(fixtures / 'demo.py', sample)
        shutil.copytree(fixtures / 'Шаблон', sample / 'Шаблон')
        (temp / '02_Программа').mkdir()
        shutil.copy2(program, temp / '02_Программа' / program.name)
        base = sample / 'Стенд_001'
        source = base / 'БД_исходная'
        clean = base / 'БД_чистая'
        materials = base / 'БД данных из КСИО'
        outgoing = base / 'Заключения'

        with serve(['demo.py','--no-browser','--port','0'], sample) as api:
            initial = api.api('state')
            check(initial['employee'] == FIRST and initial['cases'] == [], 'Стенд должен быть пустым')
            check(initial['paths'] == dict(source=str(source),clean=str(clean)),
                  'В реестре должны быть пути только к тестовой копии')
            check(all(Path(initial['destinations'][r]) == outgoing / folder for r,folder in FOLDERS.items()),
                  'Получатели должны находиться в тестовой копии')
            check(all((p/d).is_dir() for p in (source,clean) for d in ('ВС','ВО','ЭС','ТС')),
                  'В шаблоне отсутствует ресурсная папка')
            print('Демонстрационный запуск: отдельный реестр, 8 исходных/рабочих ресурсных папок и 2 получателя.')
            api.api('staff', dict(op='add',name=SECOND,role='Оператор'))
            api.api('staff', dict(op='add',name=LEAD,role='Наблюдатель'))
            originals = {p.name:p.read_bytes() for p in source.rglob('*.zip')}
            check(set(originals) == {SCHOOL, LIBRARY}, 'Учебных входящих архивов должно быть два')
            check(api.api('sync', {})['run']['added'] == 2, 'Ожидались две заявки')
            cases = api.api('state')['cases']
            nums = {k:next(c['num'] for c in cases if c['branch'] == b) for k,b in ((SCHOOL,'ЭС'),(LIBRARY,'ТС'))}
            first = api.case(nums[SCHOOL])
            api.api('case', dict(op='assign',num=first['num'],rev=first['rev'],employee=LEAD),status=400)
            api.api('staff', dict(op='role',name=LEAD,role='Оператор'))
            for c in cases:
                api.change(c,'assign',employee=LEAD)
            api.api('profile', dict(name=LEAD))
            print('Создание нового оператора и повышение наблюдателя: оба назначения подтверждены.')
            version = load_catalog(api, base, 'KSIO_81.geojson','catalog',3)
            load_catalog(api, base, 'Parcels_81.geojson','parcels',5)
            check(api.api('sync', {})['run']['added'] == 0, 'Повторная актуализация создала дубли')
            first = api.case(nums[SCHOOL])
            check(first['resource'] == 'Электроснабжение', 'Нет ресурса ЭС по папке')
            first = api.change(first, 'draft', fields=dict(resource='Теплоснабжение'))
            first = api.change(first, 'take')
            check(first['branch'] == 'ЭС' and first['resource'] == 'Теплоснабжение' and
                  Path(first['folderPath']).parent == clean / 'ЭС' and
                  api.api('archive/' + str(first['num'])) == originals[SCHOOL], 'Изменился исходный архив')
            first = api.change(first,'draft',fields=fields(True))
            num = first['num']
            independent = Client(api.origin)
            independent.api('state')
            independent.api('profile',dict(name=LEAD))
            check(independent.case(num)['applicant'] == fields(True)['applicant'] and
                  not independent.case(nums[LIBRARY])['applicant'], 'Поля разных карточек смешались')
            first = api.change(first,'register')
            first = api.change(first,'check')
            check((first['parcelRow'],first['matchRow']) == (1,2), 'Ошибочные первичные строки совпадения')
            verify_zip(api.download_ksio(first,version), materials/'11_ВПР_0020-пер-2019')
            first = api.change(first,'back')
            first = api.change(first,'back')
            corrected = fields(True)['cads']
            corrected[1] = PREFIX + '104'
            first = api.change(first,'register',fields=dict(cads=corrected))
            first = api.change(first,'check')
            check((first['parcelRow'],first['matchRow']) == (1,3), 'Ошибочные строки при повторной сверке')
            verify_zip(api.download_ksio(first,version), materials/'58_ВПж_0078-фвр-2023')
            office = save_result(api,first,OFFICE,conclusion(True),refs)
            print('Школа: смена ресурса ЭС → тепло; отдельный черновик; строки КСИО 2 → 3; вложения двух ZIP сверены с папками. Заключение сохранено в Проектный_офис.')

            library = api.change(api.case(nums[LIBRARY]),'take')
            check(api.api('archive/' + str(library['num'])) == originals[LIBRARY], 'Изменился архив библиотеки')
            library = api.change(library,'register',fields=fields(False))
            missing = api.download_ksio(library,version,status=404)
            target = materials/'УЧ_ТС_0081'
            check(missing['error'] == MISSING and missing['folder'] == str(target) and not target.exists(),
                  'Не совпали предупреждение или ожидаемый путь')
            shutil.copytree(base/'Для_проверки'/'УЧ_ТС_0081',target)
            verify_zip(api.download_ksio(library,version),target)
            library = api.change(library,'check')
            library = save_result(api,library,RSO,conclusion(False),refs)
            print('Библиотека: ожидаемое предупреждение «'+MISSING+'». После копирования материалов ZIP скачивается. Заключение сохранено в Возврат_в_РСО.')
            after = api.api('state')
            check_ranking(temp,program,after)
            check(len(refs) == 2, 'Ожидались два HTML-заключения')
            ledger = {c['num']:c for c in after['cases']}

        with serve(['demo.py','--resume',base.name,'--port','0','--no-browser'], sample) as api:
            resumed = api.api('state')
            check(resumed['roles'] == after['roles'], 'После перезапуска изменились роли')
            check(resumed['paths'] == initial['paths'] and resumed['destinations'] == initial['destinations'],
                  'После перезапуска изменились рабочие каталоги')
            api.api('profile',dict(name=LEAD))
            check(all(api.case(n) == c for n,c in ledger.items()), 'После перезапуска изменились карточки')
            # Отдельный дополнительный путь проверяется после контрольной точки 2/0/0.
            (source/'ТС'/'03_Повторная_библиотека.zip').write_bytes(originals[LIBRARY])
            check(api.api('sync',{})['run']['added'] == 1, 'Третья заявка не появилась')
            extra = next(c for c in api.api('state')['cases'] if c['num'] not in ledger)
            extra = api.change(extra,'assign',employee=LEAD)
            extra = api.change(extra,'take')
            new = fields(False)
            extra = api.change(extra,'register',fields=new)
            extra = api.change(extra,'check')
            notice = save_result(api,extra,RSO,conclusion(False),refs,issue=False)
            check(not notice['docNo'], 'Уведомлению присвоен номер заключения')
            check(len(list(outgoing.rglob('*.html'))) == 3, 'Ожидалось три печатных формы')
            check(Path(office['outputPath']).is_file() and Path(library['outputPath']).is_file(),
                  'Исходные заключения исчезли после повторного запуска')
            print('После перезапуска: роли, две карточки и заключения сохранены. На повторной доставке отдельно сформировано уведомление в РСО без заключения.')
    return refs


if __name__ == '__main__':
    try:
        run_test()
    except Exception as exc:
        print('Проверка остановлена:', exc, file=sys.stderr)
        raise SystemExit(1)
    print('Сквозная проверка учебного комплекта пройдена.')
