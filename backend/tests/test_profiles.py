import pytest

from app.profiles import Codes, ProfileError, Profiles
from app.store import Store

PASSWORD = "correct horse battery"


@pytest.fixture
def sent():
    return {}


@pytest.fixture
def profiles(tmp_path, sent):
    return Profiles(Store(tmp_path), Codes(sent.__setitem__))


def refused(expected, call, *args, **more):
    with pytest.raises(ProfileError) as error:
        call(*args, **more)
    assert error.value.code == expected


def test_sign_up_by_email_then_sign_in_by_name_or_email(profiles):
    made = profiles.sign_up("Mei_Lin", PASSWORD, email=" Mei@Example.com ")
    assert made.email == "mei@example.com"
    for who in ("mei_lin", "MEI@example.com"):
        assert profiles.sign_in(who, PASSWORD) == made
    refused("wrong_sign_in", profiles.sign_in, "mei_lin", "wrong password")
    refused("wrong_sign_in", profiles.sign_in, "nobody", PASSWORD)


def test_sign_up_by_phone_needs_the_code_that_was_sent(profiles, sent):
    profiles.codes.request("138 0000 0000")
    code = sent["+8613800000000"]
    wrong = "000000" if code != "000000" else "111111"
    refused("wrong_code", profiles.sign_up, "wei", PASSWORD, phone="13800000000", code=wrong)
    made = profiles.sign_up("wei", PASSWORD, phone="+86 138-0000-0000", code=code)
    assert profiles.sign_in("13800000000", PASSWORD) == made
    refused("wrong_code", profiles.sign_in_with_code, "13800000000", code)  # a code works once


def test_signing_in_with_a_code(profiles, sent, monkeypatch):
    clock = [1000.0]
    monkeypatch.setattr("app.profiles.time.monotonic", lambda: clock[0])
    profiles.codes.request("+447700900123")
    made = profiles.sign_up("tom", PASSWORD, phone="+447700900123", code=sent["+447700900123"])
    profiles.codes.request("+447700900123")
    refused("code_too_soon", profiles.codes.request, "+447700900123")
    assert profiles.sign_in_with_code("+447700900123", sent["+447700900123"]) == made
    profiles.codes.request("+447700900123")
    clock[0] += 301
    refused("wrong_code", profiles.sign_in_with_code, "+447700900123", sent["+447700900123"])


def test_no_sms_service_means_no_codes(tmp_path):
    refused("codes_off", Codes(None).request, "13800000000")
    refused("codes_off", Profiles(Store(tmp_path), Codes(None)).sign_up, "wei", PASSWORD, phone="13800000000", code="")


@pytest.mark.parametrize(
    "code, given",
    [
        ("bad_username", {"username": "ab"}),
        ("bad_username", {"username": "13800000000"}),
        ("bad_username", {"username": "a b c"}),
        ("weak_password", {"password": "short"}),
        ("weak_password", {"username": "longenough", "password": "LongEnough"}),
        ("bad_email", {"email": "not an address"}),
        ("bad_email", {"email": ""}),
        ("bad_phone", {"phone": "12"}),
    ],
)
def test_details_that_cannot_be_used(profiles, code, given):
    refused(code, profiles.sign_up, **({"username": "mei", "password": PASSWORD, "email": "mei@example.com"} | given))


def test_names_are_not_shared(profiles):
    profiles.sign_up("mei", PASSWORD, email="mei@example.com")
    refused("username_taken", profiles.sign_up, "MEI", PASSWORD, email="other@example.com")
    refused("email_taken", profiles.sign_up, "other", PASSWORD, email="MEI@example.com")


def test_guessing_is_stopped(profiles):
    profiles.sign_up("mei", PASSWORD, email="mei@example.com")
    for _ in range(5):
        refused("wrong_sign_in", profiles.sign_in, "mei", "guess guess")
    refused("too_many_tries", profiles.sign_in, "mei", PASSWORD)


def test_staying_signed_in_and_out(profiles, tmp_path):
    made = profiles.sign_up("mei", PASSWORD, email="mei@example.com")
    token = profiles.remember(made)
    assert profiles.recognise(token) == made
    assert profiles.recognise("made up") is None and profiles.recognise(None) is None
    stored = (tmp_path / "history.db").read_bytes()
    assert token.encode() not in stored and PASSWORD.encode() not in stored
    profiles.forget(token)
    assert profiles.recognise(token) is None


def test_each_profile_sees_only_its_own_work(tmp_path):
    store = Store(tmp_path)
    paper = {"id": "1", "created": "2026-12-29", "attempt": "16-1-reading"}
    store.keep("16-1-reading", {"answers": ["egg"]}, "a")
    assert store.unfinished("a")["16-1-reading"]["answers"] == ["egg"]
    assert store.unfinished("b") == {} == store.unfinished()
    store.save_paper(paper, "a")
    assert store.unfinished("a") == {} and store.papers("a") == [paper] and store.papers("b") == []
    store.clear("b")
    assert store.papers("a") == [paper]
