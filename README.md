# Flight Console

Flight Console is an interactive dashboard for exploring U.S. airline operations in 2024. It links daily flight records, airport and route networks, monthly passenger traffic, and public company filings.

**[Download the complete dashboard and data](https://github.com/lio-snp/comp7507-flight-console/releases/download/v1.0.0/Flight-Console-complete.zip)** · [Release notes](https://github.com/lio-snp/comp7507-flight-console/releases/tag/v1.0.0) · [Data and methods](STORY_REVIEW.md)

![Houston route map during Hurricane Beryl with IAH to LAX selected](docs/screenshots/houston-routes.png)

*The map shows July 8 cancellations around Houston. The route table covers July 1–15.*

## Two ways to explore

- **Start with an airline.** Compare daily cancellations with a weekday baseline, then open the operating carrier's quarterly results, its parent's consolidated results, and the relevant filing.
- **Start with an event.** Align flights to the start of a disruption, find the affected airports and routes, then use monthly passenger traffic to put the market in context.

| Event response | Airline finance |
| --- | --- |
| [![Hurricane Beryl timeline with hourly schedules and daily cancellation rates](docs/screenshots/event-response.png)](docs/screenshots/event-response.png) | [![Endeavor and Delta financial results alongside a Delta filing excerpt](docs/screenshots/airline-finance.png)](docs/screenshots/airline-finance.png) |

## Run locally

Download and extract the complete ZIP from Releases. With Python 3.11 or newer, run the following from the extracted `Flight-Console` directory on macOS or Linux.

```sh
./start.sh
```

Open the dashboard at [localhost:8067](http://127.0.0.1:8067/). The first run may need internet access to install dependencies. On Windows, install `requirements.txt` in a Python virtual environment and run `python app.py`.

For development, clone the repository and copy `data/`, `assets/filings/`, and `assets/census-map.png` from the release into the checkout. Run `python test_pilot.py` with the project dependencies installed to check the data and query results.

Built with Dash, Plotly, D3, and SQLite. Data comes from the U.S. Bureau of Transportation Statistics and public company disclosures.
