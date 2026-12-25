"""Partial credit notes for fixed sandbox profiles. Quantities in thousandths, money in kuruş."""

from decimal import Decimal
import json
from bill import example, build, RATES, ET, ns, submit
from reconcile import BASE, MORE, FILES, ROOT, validate
from ledger import transaction, HOME
from client import API, VKN
from verify import download, status
import pymupdf

CASES = json.loads((ROOT / "partial.json").read_text())
ORIGINAL = {**BASE, **MORE}


def prorate(value, q, capacity):
    return (2 * value * q + capacity) // (2 * capacity)


def split(data, units, used=None):
    lines = data["lines"]
    if used is None:
        used = [0] * len(lines)
    if len(units) != len(lines) or len(used) != len(lines):
        raise ValueError("Kalemler")
    rate = RATES[data["tax"]["code"]] if data.get("tax") else 0
    result = dict(total=0, lines=[])
    cut = 0
    for i, (l, q, previous) in enumerate(zip(lines, units, used)):
        cap = int(Decimal(str(l["quantity"])) * 1000)
        if (
            any(type(v) != int or v < 0 for v in (q, previous))
            or previous + q > cap
            or (l["unit"] == "Sefer" and q % 1000)
        ):
            raise ValueError("İade miktarı")
        if not q:
            continue
        share = lambda n: prorate(n, q + previous, cap) - prorate(n, previous, cap)
        net, vat = share(l["net"]), share(l["vat"])
        if net <= 0:
            raise ValueError("Boş tutar")
        result["lines"].append(
            dict(l, net=net, vat=vat, quantity=Decimal(q) / 1000, sourceIndex=i)
        )
        result["total"] += net + vat
        cut += share((l["vat"] * rate + 5) // 10)
    if not result["lines"]:
        raise ValueError("Boş iade")
    if rate:
        result["tax"] = dict(data["tax"], withheld=cut, payable=result["total"] - cut)
    return result


def credit(kind):
    ref = CASES[kind]
    data = split(example(kind), ref["units"])
    return build(kind, data, ref["uid"], ref["no"], ref["date"], ORIGINAL[kind])


def verify_credit(kind, raw, pdf=None):
    ref = CASES[kind]
    original = ORIGINAL[kind]
    root = ET.fromstring(raw, ET.XMLParser(resolve_entities=False, no_network=True))
    expected = ET.fromstring(credit(kind))

    def compare(node, want, path, number=False):
        actual = node.findall(path, ns)
        target = want.findall(path, ns)
        if len(actual) != 1 or len(target) != 1:
            raise ValueError(path)
        a, b = actual[0], target[0]
        if (Decimal(a.text) != Decimal(b.text) if number else a.text != b.text) or any(
            a.get(k) != v for k, v in b.attrib.items()
        ):
            raise ValueError(path)

    if root.tag != expected.tag or root.findall(".//cac:WithholdingTaxTotal", ns):
        raise ValueError("Belge")
    for name in [
        "ID",
        "IssueDate",
        "InvoiceTypeCode",
        "UUID",
        "ProfileID",
        "DocumentCurrencyCode",
        "LineCountNumeric",
    ]:
        compare(root, expected, "cbc:" + name)
    for name in ["ID", "IssueDate", "DocumentTypeCode"]:
        compare(
            root,
            expected,
            "cac:BillingReference/cac:InvoiceDocumentReference/cbc:" + name,
        )
    for role in ["Supplier", "Customer"]:
        compare(
            root,
            expected,
            "cac:Accounting" + role + "Party/cac:Party/cac:PartyIdentification/cbc:ID",
        )
    for name in [
        "LineExtensionAmount",
        "TaxExclusiveAmount",
        "TaxInclusiveAmount",
        "PayableAmount",
    ]:
        compare(root, expected, "cac:LegalMonetaryTotal/cbc:" + name, True)
    compare(root, expected, "cac:TaxTotal/cbc:TaxAmount", True)
    lines = root.findall("cac:InvoiceLine", ns)
    for line, want in zip(lines, expected.findall("cac:InvoiceLine", ns), strict=True):
        for p in [
            "cbc:ID",
            "cbc:InvoicedQuantity",
            "cbc:LineExtensionAmount",
            "cac:Price/cbc:PriceAmount",
            "cac:TaxTotal/cbc:TaxAmount",
            "cac:TaxTotal/cac:TaxSubtotal/cbc:Percent",
        ]:
            compare(line, want, p, True)
    amount = root.findtext("cac:LegalMonetaryTotal/cbc:PayableAmount", namespaces=ns)
    if pdf is not None:
        with pymupdf.open(stream=pdf, filetype="pdf") as doc:
            text = " ".join(p.get_text() for p in doc)
            if not all(
                t in text
                for t in [ref["uid"], ref["no"], original["no"], "IADE", amount, "TEST"]
            ):
                raise ValueError("PDF")
    return int(Decimal(amount) * 100)


def check(api, kind):
    ref = CASES[kind]
    s = status(api, kind, ref["uid"], ref["no"])
    if s not in ("SEND - SUCCEED", "RECEIVE - SUCCEED"):
        raise ValueError("Sonuç bekleniyor")
    xml, pdf = (download(api, kind, ref["uid"], fmt) for fmt in ("XML", "PDF"))
    amount = verify_credit(kind, xml, pdf)
    for ext, data in [("xml", xml), ("pdf", pdf)]:
        (FILES / ("P" + kind + "." + ext)).write_bytes(data)
    return amount


def submit_once(api, kind, home, folder=FILES):
    """Published sandbox fixtures are pinned. Reopening never sends another return."""
    ref = CASES[kind]
    validate(folder, kind, kind, ORIGINAL[kind])
    xml = credit(kind)
    verify_credit(kind, xml)
    if api.check(VKN) != "EF":
        raise ValueError("Alıcı")
    with transaction(home) as db:
        db.execute(
            "CREATE TABLE IF NOT EXISTS sent(uid TEXT PRIMARY KEY,no TEXT UNIQUE)"
        )
        fresh = db.execute(
            "INSERT OR IGNORE INTO sent VALUES(?,?)", (ref["uid"], ref["no"])
        ).rowcount
        if db.execute("SELECT no FROM sent WHERE uid=?", (ref["uid"],)).fetchone() != (
            ref["no"],
        ):
            raise ValueError("ETTN")
    if fresh and ref["uid"] not in ALREADY_SUBMITTED:
        result = submit(api, kind, ref["uid"], xml)
        if result.get("INVOICE_ID") != ref["no"]:
            raise ValueError("Numara")
        return "PENDING"
    return check(api, kind)


ALREADY_SUBMITTED = frozenset(
    ["5a52e742-c3ae-45b1-9dd8-32c7d9bc16c0", "2eb17e5d-558c-4dfb-9d99-7c62b1d9c76f"]
)
