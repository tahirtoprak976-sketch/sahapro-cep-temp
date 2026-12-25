"""SOLO test kit. Only İZİBİZ sandbox WSDLs and sandbox operations."""

import re, uuid, zeep
from zeep.cache import SqliteCache
from pathlib import Path
from zeep.transports import Transport
from zeep.helpers import serialize_object
from zeep.exceptions import Fault
from requests import Session

HOST = "https://efaturatest.izibiz.com.tr"
PATHS = ["/AuthenticationWS", "/EInvoiceWS", "/EIArchiveWS/EFaturaArchive"]
VKN = "4840847211"
PK = "urn:mail:defaultpk@izibiz.com.tr"
GB = "urn:mail:defaultgb@izibiz.com.tr"
PERSON = "11111111111"


class Sandbox(Session):
    def send(self, request, **kw):
        url = request.url.replace(HOST + ":443/", HOST + "/")
        if not any(
            (
                url == HOST + p
                if request.method == "POST"
                else request.method == "GET"
                and re.fullmatch(re.escape(HOST + p) + r"\?(wsdl|xsd=\d+)", url)
            )
            for p in PATHS
        ):
            raise ValueError("TEST dışı adres")
        kw["allow_redirects"] = False
        r = super().send(request, **kw)
        if 300 <= r.status_code < 400:
            raise ValueError("Yönlendirme")
        return r


def connect(index):
    t = Transport(
        session=Sandbox(),
        timeout=25,
        operation_timeout=35,
        cache=SqliteCache(str(Path(__file__).with_name("cache.db")), timeout=86400),
    )
    return zeep.Client(HOST + PATHS[index] + "?wsdl", transport=t)


class API:
    def __init__(self, password):
        self.services = {}
        self.token = "0"
        self.token = self.call(0, "Login", USER_NAME="izibiz-test2", PASSWORD=password)[
            "SESSION_ID"
        ]
        if not self.token:
            raise ValueError("Oturum açılamadı")

    def call(self, index, operation, compressed="N", **params):
        if index not in self.services:
            self.services[index] = connect(index).service
        header = dict(
            SESSION_ID=self.token,
            APPLICATION_NAME="SAHAPRO-SOLO-TEST",
            CLIENT_TXN_ID=str(uuid.uuid4()),
            COMPRESSED=compressed,
        )
        result = serialize_object(
            self.services[index][operation](REQUEST_HEADER=header, **params)
        )
        if (
            not result
            or result.get("ERROR_TYPE")
            or (result.get("REQUEST_RETURN") or {}).get("RETURN_CODE", 0) != 0
        ):
            raise ValueError(operation + " doğrulanamadı")
        return result

    def check(self, vkn):
        if vkn not in (VKN, PERSON):
            raise ValueError("TEST alıcısı gerekli")
        r = self.call(
            0, "CheckUser", USER=dict(IDENTIFIER=vkn), DOCUMENT_TYPE="INVOICE"
        )
        users = r["USER"]
        if any(u["IDENTIFIER"] != vkn for u in users):
            raise ValueError("Alıcı uyuşmuyor")
        if vkn == VKN and any(
            u["ALIAS"] == PK
            and u["UNIT"] == "PK"
            and u.get("DELETED") not in ("Y", "1")
            for u in users
        ):
            return "EF"
        if vkn == PERSON and users == []:
            return "EA"
        raise ValueError("Mükellef teyidi yok")
