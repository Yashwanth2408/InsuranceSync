# InsureSync – AI-Powered Claims Workflow Engine

![Status](https://img.shields.io/badge/Status-Active_Development-green)
![Stack](https://img.shields.io/badge/Stack-MERN_%2B_OpenAI-blue)
![Focus](https://img.shields.io/badge/Sector-InsurTech-purple)

## 🚀 Overview
**InsureSync** is a B2B insurance dashboard designed to replace legacy spreadsheet-based claim processing with an intelligent, automated workflow. By integrating **LLM-driven document parsing**, InsureSync ingests unstructured claim documents (PDFs, images) and automatically populates structured databases, reducing manual data entry time by an estimated **40%**.

The platform is built to handle complex, multi-step claim forms with robust state management, ensuring data integrity for insurance adjusters and enterprise clients.

## ⚡ Key Features

### 1. AI-Driven Document Parsing
* **Automated Extraction:** Utilizes **OpenAI's API** to parse uploaded claim documents (invoices, medical reports, police reports).
* **Structured Output:** Converts unstructured text into JSON schemas compatible with the MongoDB backend.
* **Error Detection:** Automatically flags missing fields or low-confidence extractions for human review (Human-in-the-Loop).

### 2. Multi-Step Claim Intake (Redux)
* **State Persistence:** Powered by **Redux Toolkit**, the complex intake form allows agents to switch contexts without losing data.
* **Dynamic Validation:** Real-time field validation ensures compliance with insurance policy requirements before submission.

### 3. Claims Dashboard
* **Real-Time Analytics:** Visualizes claim velocity, pending approvals, and payout totals.
* **Role-Based Access:** Differentiates between "Claimant," "Adjuster," and "Admin" views.

## 🛠️ Tech Stack

* **Frontend:** React.js, Redux Toolkit, Tailwind CSS
* **Backend:** Node.js, Express.js
* **Database:** MongoDB (NoSQL for flexible claim schemas)
* **AI Integration:** OpenAI API (GPT-4o) for OCR and entity extraction
* **DevOps:** Docker (Containerization)

## 🏗️ Architecture
The application follows a standard **MVC** architecture with a decoupled AI service layer:

1.  **Client:** React App handles the UI and State (Redux).
2.  **API Gateway:** Express.js routes requests and manages authentication (JWT).
3.  **Controller:** Business logic determines if a claim needs AI parsing or manual review.
4.  **AI Service:** An isolated module sends prompts + file buffers to OpenAI and cleans the response.
5.  **Persistence:** MongoDB stores the sanitized claim objects.

## 🚧 Roadmap
- [x] Core Authentication & User Roles
- [x] Multi-step Claim Form UI (Redux Integration)
- [x] Basic OpenAI Document Parsing Pipeline
- [ ] Integration with Email APIs for automated status updates
- [ ] Payment Gateway integration for payout automation

---
*This project is currently under active development. For access to the full codebase or architectural diagrams, please contact the maintainer.*
