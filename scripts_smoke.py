import asyncio

from services.aggregator import search_templates


async def main():
    data = await search_templates("答辩", use_cache=False)
    print("query", data["query"])
    print("total", data["total"])
    print("health")
    for h in data["health"]:
        print(" ", h)
    print("top titles:")
    for it in data["items"][:8]:
        print(" -", it["source"], it["title"][:50], "pal", it.get("palette"))
    print("board", data["palette_board"]["theme"]["accent"])
    print("advice", data["palette_board"]["advice"])


if __name__ == "__main__":
    asyncio.run(main())
