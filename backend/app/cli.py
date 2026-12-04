"""Command line helpers.

    python -m app.cli init-db         create the database tables
    python -m app.cli create-admin    create an administrator account (password is prompted)
"""
import argparse
import getpass
import os
import sys

from pydantic import ValidationError
from sqlalchemy import select
from sqlalchemy.orm import Session

from . import models, schemas
from .database import SessionLocal, init_db
from .security import hash_password


class AdminExistsError(Exception):
    pass


def create_admin(db: Session, *, full_name: str, email: str, phone: str, password: str) -> models.User:
    data = schemas.AdminCreateIn(full_name=full_name, email=email, phone=phone, password=password)
    if db.scalar(select(models.User.id).where(models.User.email == data.email)):
        raise AdminExistsError(f"An account with the email {data.email} already exists")
    admin = models.User(
        full_name=data.full_name,
        email=data.email,
        phone=data.phone,
        password_hash=hash_password(data.password),
        role=models.Role.ADMIN.value,
    )
    db.add(admin)
    db.commit()
    db.refresh(admin)
    return admin


def _prompt(label: str, value: str | None) -> str:
    return value if value else input(f"{label}: ").strip()


def _command_create_admin(args: argparse.Namespace) -> int:
    init_db()
    full_name = _prompt("Full name", args.name)
    email = _prompt("Email", args.email)
    phone = _prompt("Phone", args.phone)
    password = os.getenv("ADMIN_PASSWORD") or ""
    if not password:
        password = getpass.getpass("Password: ")
        if getpass.getpass("Repeat password: ") != password:
            print("Passwords do not match.", file=sys.stderr)
            return 1
    with SessionLocal() as db:
        try:
            admin = create_admin(db, full_name=full_name, email=email, phone=phone, password=password)
        except ValidationError as exc:
            for err in exc.errors():
                print(f"{err['loc'][0]}: {str(err['msg']).removeprefix('Value error, ')}", file=sys.stderr)
            return 1
        except AdminExistsError as exc:
            print(str(exc), file=sys.stderr)
            return 1
    print(f"Administrator created: {admin.email}")
    return 0


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(prog="python -m app.cli")
    sub = parser.add_subparsers(dest="command", required=True)
    sub.add_parser("init-db", help="Create database tables")
    admin = sub.add_parser("create-admin", help="Create an administrator account")
    admin.add_argument("--name")
    admin.add_argument("--email")
    admin.add_argument("--phone")
    args = parser.parse_args(argv)

    if args.command == "init-db":
        init_db()
        print("Database ready.")
        return 0
    return _command_create_admin(args)


if __name__ == "__main__":
    raise SystemExit(main())
