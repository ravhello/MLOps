# Delivery Data Prep

An MLOps walkthrough for preparing delivery records before a regression study. The [notebook](standardized_model_comparison.ipynb) standardizes column names, filters missing and zero measurements, applies interquartile-range checks to volume and weight, encodes sender and recipient labels, and creates a 60/20/20 train, validation and test split with seed 42.

**[Inspect the 16-record browser walkthrough](https://ravhello.github.io/MLOps/#walkthrough)** · [Delivery data technical replays](https://ravhello.github.io/technical-replays/delivery-data/)

## Explore the three examples

| Example | What you can inspect |
| --- | --- |
| [Delivery Data Prep](https://ravhello.github.io/MLOps/#walkthrough) | Follow an invented 16-row dataset through validation, integer encoding and splitting. See why three rows are rejected and where each of the 13 retained rows is assigned. |
| [Shipment address normalization](https://insightfully.it/en/projects/#logistica) | Match complete, normalized delivery addresses. Incomplete addresses and inconsistent country or postcode information go to review. |
| [Shipment weight imputation](https://insightfully.it/en/projects/#imputazione) | Estimate a missing weight and compare prediction errors on four separate shipments with known weights. |

The browser uses an invented fixture and its own deterministic shuffle. For the notebook workflow, open `standardized_model_comparison.ipynb` in Jupyter with the workbook alongside it.

## Validation boundary

The notebook learns outlier fences and categorical mappings before splitting. For a held-out evaluation, fit data-dependent rules and encodings on training records and reuse those rules for validation and test. Choose grouped or chronological partitions when repeat deliveries or temporal drift would otherwise make the holdout unrepresentative.
