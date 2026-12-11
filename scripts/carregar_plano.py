#!/usr/bin/env python3
"""Carrega um plano financeiro (arquivo JSON) no Assistente CG pela API.

Uso:
    python3 scripts/carregar_plano.py --url http://localhost:8081 --email voce@exemplo.com \
        dados-pessoais/plano-financeiro-2027.json

A senha é pedida no terminal (não aparece na tela e não fica salva). O script usa apenas a API
pública do app, com o seu login, e cria: categorias, lançamentos (previstos), metas e caixinhas.

É seguro rodar mais de uma vez: o que já existe (mesmo nome; ou mesma descrição, data e valor
para lançamentos) é pulado. Nada é apagado nem alterado.

Use --dry-run para só listar o que seria criado.

O arquivo de dados é pessoal: guarde-o em dados-pessoais/ (ignorado pelo git), nunca no repositório.
"""

import argparse
import getpass
import json
import sys
import urllib.error
import urllib.parse
import urllib.request
from decimal import Decimal


class Api:
    def __init__(self, base_url, dry_run):
        self.base = base_url.rstrip("/")
        self.token = None
        self.dry_run = dry_run

    def call(self, method, path, body=None):
        data = None if body is None else json.dumps(body).encode()
        req = urllib.request.Request(self.base + path, data=data, method=method)
        req.add_header("Accept", "application/json")
        if data is not None:
            req.add_header("Content-Type", "application/json")
        if self.token:
            req.add_header("Authorization", "Bearer " + self.token)
        try:
            with urllib.request.urlopen(req, timeout=30) as resp:
                raw = resp.read()
                return json.loads(raw) if raw else None
        except urllib.error.HTTPError as e:
            detail = e.read().decode(errors="replace")[:500]
            raise SystemExit(f"Erro {e.code} em {method} {path}: {detail}") from None
        except urllib.error.URLError as e:
            raise SystemExit(f"Não consegui falar com {self.base}: {e.reason}") from None

    def create(self, path, body, label):
        if self.dry_run:
            print(f"  [simulação] criaria {label}")
            return None
        result = self.call("POST", path, body)
        print(f"  criado: {label}")
        return result


def money(value):
    return Decimal(str(value)).quantize(Decimal("0.01"))


def main():
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("arquivo", help="JSON com o plano (veja docs/PLANO_FINANCEIRO.md)")
    parser.add_argument("--url", required=True, help="Endereço do app, ex.: http://localhost:8081")
    parser.add_argument("--email", required=True)
    parser.add_argument("--dry-run", action="store_true", help="Só mostra o que seria criado")
    args = parser.parse_args()

    with open(args.arquivo, encoding="utf-8") as f:
        plan = json.load(f)

    api = Api(args.url, args.dry_run)
    password = getpass.getpass("Senha do Assistente CG: ")
    auth = api.call("POST", "/api/auth/login", {"email": args.email, "password": password})
    del password
    api.token = auth["accessToken"]
    print(f"Conectado como {auth['user'].get('email', args.email)}.")

    # Categorias: cria as padrão se a conta não tem nenhuma; depois as do plano que faltarem.
    print("Categorias")
    cats = api.call("GET", "/api/finance/categories")
    if not cats and not args.dry_run:
        api.call("POST", "/api/finance/categories/defaults")
        cats = api.call("GET", "/api/finance/categories")
        print("  criadas as categorias padrão")
    by_name = {(c["kind"], c["name"].lower()): c for c in cats}
    for c in plan.get("categories", []):
        key = (c["kind"], c["name"].lower())
        if key in by_name:
            continue
        created = api.create("/api/finance/categories", {"name": c["name"], "kind": c["kind"], "archived": False},
                             f"categoria {c['name']}")
        if created:
            by_name[key] = created

    def category_id(kind, name):
        if not name:
            return None
        c = by_name.get((kind, name.lower()))
        if c is None and not args.dry_run:
            raise SystemExit(f"Categoria '{name}' ({kind}) não existe. Inclua-a em 'categories'.")
        return c["id"] if c else None

    # Metas (Vision Board).
    print("Metas")
    goals = {g["title"].lower(): g for g in api.call("GET", "/api/goals")}
    for g in plan.get("goals", []):
        if g["title"].lower() in goals:
            continue
        body = {k: g.get(k) for k in ("title", "description", "motivation", "category", "targetYear",
                                      "targetQuarter", "deadline", "metricUnit", "metricStart",
                                      "metricCurrent", "metricTarget")}
        body["status"] = "ACTIVE"
        created = api.create("/api/goals", body, f"meta {g['title']}")
        if created:
            goals[g["title"].lower()] = created

    # Caixinhas, opcionalmente ligadas a uma meta pelo título.
    print("Caixinhas")
    existing_savings = {s["name"].lower() for s in api.call("GET", "/api/finance/savings")}
    for s in plan.get("savings", []):
        if s["name"].lower() in existing_savings:
            continue
        goal = goals.get((s.get("goal") or "").lower())
        body = {"name": s["name"], "kind": s["kind"], "targetAmount": s.get("targetAmount"),
                "targetDate": s.get("targetDate"), "goalId": goal["id"] if goal else None,
                "archived": False, "notes": s.get("notes")}
        api.create("/api/finance/savings", body, f"caixinha {s['name']}")

    # Lançamentos previstos.
    print("Lançamentos")
    seen_months = {}
    for t in plan.get("transactions", []):
        month = t["dueDate"][:7]
        if month not in seen_months:
            listed = api.call("GET", "/api/finance/transactions?" + urllib.parse.urlencode({"month": month}))
            seen_months[month] = {(x["description"].lower(), x["dueDate"], money(x["amount"])) for x in listed}
        key = (t["description"].lower(), t["dueDate"], money(t["amount"]))
        if key in seen_months[month]:
            continue
        body = {"kind": t["kind"], "description": t["description"], "amount": str(money(t["amount"])),
                "dueDate": t["dueDate"], "categoryId": category_id(t["kind"], t.get("category")),
                "fixed": bool(t.get("fixed", False)), "notes": t.get("notes")}
        api.create("/api/finance/transactions", body,
                   f"{t['dueDate']} {t['description']} R$ {money(t['amount'])}")
        seen_months[month].add(key)

    print("Pronto." if not args.dry_run else "Simulação concluída; nada foi gravado.")


if __name__ == "__main__":
    try:
        main()
    except KeyboardInterrupt:
        sys.exit(130)
