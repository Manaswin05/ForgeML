"""End-to-end API smoke test for ForgeML."""
import io
import requests

BASE_URL = "http://localhost:8000"


def test_health():
    response = requests.get(f"{BASE_URL}/api/health", timeout=5)
    assert response.status_code == 200, f"Health check failed: {response.status_code}"
    assert response.json()["status"] == "ok"
    print("✓ API health endpoint ok")


def test_api_docs():
    response = requests.get(f"{BASE_URL}/docs", timeout=5)
    assert response.status_code == 200, f"Docs failed: {response.status_code}"
    print("✓ API docs available at /docs")


def test_upload():
    csv_payload = (
        "Age,Salary,Years_Experience,Performance_Score,Department,Promoted\n"
        "25,35000,1,72,Sales,0\n"
        "35,55000,7,85,Engineering,1\n"
        "42,78000,14,92,Engineering,1\n"
        "29,42000,3,78,Sales,0\n"
        "38,62000,9,88,Product,1\n"
        "24,33000,1,70,Support,0\n"
        "46,88000,18,95,Engineering,1\n"
        "31,48000,4,80,Product,0\n"
        "36,59000,8,86,Sales,1\n"
        "27,39000,2,74,Support,0\n"
    )
    files = {"file": ("sample_hr.csv", io.BytesIO(csv_payload.encode()), "text/csv")}
    response = requests.post(f"{BASE_URL}/api/upload", files=files, timeout=10)
    assert response.status_code == 200, f"Upload failed: {response.status_code} - {response.text}"
    data = response.json()
    assert data["status"] == "success"
    print(f"✓ Dataset uploaded: {data['info']['rows']} rows, {data['info']['columns']} columns")
    return data


def test_profile():
    response = requests.get(f"{BASE_URL}/api/profile", timeout=10)
    assert response.status_code == 200, f"Profile failed: {response.status_code}"
    data = response.json()
    assert "completeness_pct" in data
    assert "insights" in data
    print(f"✓ Profile loaded: {data['completeness_pct']}% complete, {data['duplicates']} duplicates")
    return data


def test_analysis():
    analysis_request = {
        "target_column": "Promoted",
        "feature_columns": ["Age", "Salary", "Years_Experience", "Performance_Score"],
    }
    response = requests.post(f"{BASE_URL}/api/analysis", json=analysis_request, timeout=30)
    assert response.status_code == 200, f"Analysis failed: {response.status_code} - {response.text}"
    data = response.json()
    assert data["status"] == "success"
    assert "model_comparisons" in data
    assert "data_description" in data
    print("✓ Analysis & CV benchmark completed")
    return data


def test_training():
    training_config = {
        "target_column": "Promoted",
        "feature_columns": ["Age", "Salary", "Years_Experience", "Performance_Score", "Department"],
        "model_type": "random_forest",
        "model_name": "hr_smoke_rf",
        "cleaning_operations": {
            "drop_duplicates": True,
            "fill_numeric_median": True,
            "one_hot_encode": True,
            "standard_scale": True,
        },
        "hyperparameters": {"n_estimators": 30, "max_depth": 5},
    }
    response = requests.post(f"{BASE_URL}/api/train", json=training_config, timeout=20)
    assert response.status_code == 200, f"Training failed: {response.status_code} - {response.text}"
    data = response.json()
    print(f"✓ Model trained: {data['model_type']} ({data['task_type']})")
    return data


def test_predict():
    payload = {
        "data": {
            "Age": 37,
            "Salary": 64000,
            "Years_Experience": 9,
            "Performance_Score": 89,
            "Department": "Engineering",
        }
    }
    response = requests.post(f"{BASE_URL}/api/predict", json=payload, timeout=10)
    assert response.status_code == 200, f"Prediction failed: {response.status_code} - {response.text}"
    data = response.json()
    print(f"✓ Prediction ok: {data['prediction']} (confidence={data.get('confidence')})")
    return data


def test_reset():
    response = requests.delete(f"{BASE_URL}/api/reset", timeout=5)
    assert response.status_code == 200
    print("✓ Session reset ok")


if __name__ == "__main__":
    print("Testing ForgeML API...\n")
    try:
        test_health()
        test_api_docs()
        test_upload()
        test_profile()
        test_analysis()
        test_training()
        test_predict()
        test_reset()
        print("\n✓ All tests passed!")
    except AssertionError as e:
        print(f"\n✗ Test failed: {e}")
        raise SystemExit(1)
    except Exception as e:
        print(f"\n✗ Error: {e}\nMake sure the server is running: python run.py dev")
        raise SystemExit(1)
