# College, in perspective.

CSE 332 capstone by Daniel Zhou and Matthew Chang. A single-screen visual analytics dashboard exploring the question: **Do colleges with higher net prices consistently report stronger completion and earnings outcomes, and how does debt change the comparison?**

## Run the dashboard

Install [Node.js](https://nodejs.org/).

Run this command in the project folder:

```sh
npm start
```

Open **http://127.0.0.1:3320** in browser. 

If port 3320 is occupied, stop the existing server or set another port. 
In PowerShell:
```powershell
$env:PORT = '3321'
npm start
```

## Project Objectives

The dashboard focuses on four connected areas:
Cost and outcomes: Show the relationship between annual net price, completion rates, and earnings
Debt and earnings: Identify colleges with relatively high student debt compared to earnings
Accessibility: Compare net prices for students and examine representation of Pell Grant recipients
School comparisons: Identify schools with similar costs, financial aid, completion, and earnings profile

## Explore the Dashboard

All four visualization panels share one institution pool and one linked selection, identified by College Scorecard UNITID.
The Four Panels
1. Cost and outcomes:  A scatter plot showing net price (x-axis) vs ten year earnings (y-axis) by default. 
-Can be changed using dropdown menus so either axis can be any of the 16 numerical dimensions. 
- The colour represents institution control. 
- Users can drag a box to select schools.
2. Debt and earnings: A scatter plot showing median graduate debt (x-axis) vs ten year earnings (y-axis) by default. 
- Can be changed using dropdown menus so either axis can be any of the 16 numerical dimensions. 
- It shows a trend but does not prove bad value. 
- A toggle can show PCA profiles.
3. Group comparison: Horizontal bars of group medians for any chosen numerical dimension. 
- Groups default to control and can be switched to region or locale. Shows
- valid school counts and highlights the selection against the filtered pool.
4. Parallel coordinates: 
- Six default axes (net price, debt, ten-year earnings, completion, retention, Pell share). 
- An axis picker swaps in any of the other 10 numerical dimensions.
- Brush several axes to select schools meeting multiple criteria.

## Interactions

The dashboard includes:
- State, region, institution control, and locale filters.
- A maximum annual net price slider.
- College name and UNITID search 
- Linked selections across all panels
- Replace, add , ant intersect selection modes
- A reset option to restore the pool to normal

Other details:
- Drag scatterplot boxes to select institutions
- Choose, replace, add, or intersect to combine selctions
- Drag parallel-coordinate axis titles horizontally to reorder dimensions
- Drag vertically on an axis to select a range, move interval, or resize its endpoints 
- Click unused space on an axi to clear range
- Multiple parallel-coordinate ranges combine using AND logic
- Focus an axis title and use the arrow keys to reorder it or Delete to clear range
- Hover over or select an institution to view its profile

## Suggested walkthrough:

1. Select New York
2. Compare public and private nonprofit institutions
3. Brush a lower-price range in the cost plot
4. Inspect earnings, debt and completion in the linked vviews
5. Change net price to measure families earning $0-30000
6. Clear the selection and switch to PCA to explore schools with similar profiles

## Data and interpretation

The source is the U.S. Department of Education's **College Scorecard, Most Recent Cohorts institution archive dated May 19, 2025**.

The archive contains 6,429 rows and 3,306 columns. The prepared dataset contains 1,911 eligible institutions and 22 selected variables.

The original archive was retrieved from a public GitHub mirror because the official download was corrupted at the time.

Sources:
- [Source repository](https://github.com/chhuang216/student-outcomes-reporting)
- [College Scorecard official data and documentation](https://collegescorecard.ed.gov/data/)
- `data/provenance.json` records the pinned source commit, source URL, archive SHA-256, and extraction rules.

## Selected Variables
The prepared dataset contains 22 variables.

16 numerical dimensions
- Category
- Variables
- Size and cost
- Enrollment, cost of attendance, in-state tuition, out-of-state tuition
- Net price 
- Overall net price, low-income net price, high-income net price
- Admissions and outcomes
- Admission rate, average SAT, six-year completion rate
- Students and aid
- First-year retention rate, Pell Grant recipient share, federal loan recipient share
- Debt and earnings
- Median graduate federal debt, median earnings six years after entry, median earnings ten years after entry

4 categorical dimensions
- State
- Institution control (public, private nonprofit, or for-profit)
- Region
- Locale (city, suburb, town, or rural)

2 reference fields
- UNITID
- Institution name

UNITID is used to identify and link institutions across all visualizations. Institution names are used for labeling.

## PCA and K-Means Clustering

- Inputs: net price, debt, ten-year earnings, completion, retention, Pell share, and enrollment.
- Apply log(1 + x) to skewed dollar and count variables, then standardize.
- Use complete cases first, report who was excluded, and test whether filling gaps with the median changes results.
- Review highly overlapping measures.
- Compare K = 2 to 6 using inertia, silhouette, and interpretability, and show PCA variance and loadings.
- PCA coordinates stay fixed when filters change.

## AI Disclosure 
Utilized AI as a development assistant and helped streamline text and code after user input is prompted. ChatGPT Codex and Claude Anthropic assisted with the implementation, explanatory code comments, analysis of the exported results.