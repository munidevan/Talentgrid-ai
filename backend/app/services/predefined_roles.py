"""Predefined HR job role templates for HireRank AI."""

from typing import Any, Dict, List

PREDEFINED_ROLES: List[Dict[str, Any]] = [
    {
        "key": "ai_engineer",
        "title": "AI Engineer",
        "department": "Artificial Intelligence",
        "required_experience_years": 2.0,
        "required_skills": ["Python", "PyTorch", "TensorFlow", "NLP", "LLMs", "REST API", "Docker"],
        "optional_skills": ["LangChain", "FastAPI", "RAG", "Vector Databases", "Kubernetes", "Hugging Face"],
        "education_requirements": ["Bachelor's degree in Computer Science, AI, or related field"],
        "responsibilities": [
            "Design, fine-tune, and deploy production NLP and generative AI models.",
            "Build scalable inference APIs and retrieval-augmented generation pipelines.",
            "Evaluate model accuracy, latency, fairness, and hallucination guardrails.",
        ],
        "description": (
            "We are looking for an AI Engineer to design and ship production AI systems using Python, "
            "PyTorch or TensorFlow, NLP, and large language models. Experience building REST APIs, "
            "vector search pipelines, and containerized deployments with Docker is required."
        ),
    },
    {
        "key": "machine_learning_engineer",
        "title": "Machine Learning Engineer",
        "department": "Machine Learning",
        "required_experience_years": 2.0,
        "required_skills": ["Python", "Scikit-learn", "PyTorch", "SQL", "Feature Engineering", "MLOps", "Docker"],
        "optional_skills": ["TensorFlow", "XGBoost", "MLflow", "Kubernetes", "Spark", "AWS"],
        "education_requirements": ["Bachelor's or Master's in Computer Science, Statistics, or Engineering"],
        "responsibilities": [
            "Train, validate, and optimize supervised and unsupervised ML models.",
            "Automate training pipelines, feature stores, and model monitoring.",
            "Collaborate with data engineers and product teams to ship low-latency scoring services.",
        ],
        "description": (
            "Seeking a Machine Learning Engineer skilled in Python, Scikit-learn, PyTorch, SQL, and MLOps "
            "to build end-to-end training pipelines, perform feature engineering, and deploy reliable models."
        ),
    },
    {
        "key": "python_developer",
        "title": "Python Developer",
        "department": "Engineering",
        "required_experience_years": 2.0,
        "required_skills": ["Python", "FastAPI", "Django", "SQL", "PostgreSQL", "REST API", "Git"],
        "optional_skills": ["Flask", "Celery", "Redis", "Docker", "MongoDB", "Pytest"],
        "education_requirements": ["Bachelor's degree in Computer Science or equivalent experience"],
        "responsibilities": [
            "Develop clean, modular backend services and RESTful APIs in Python.",
            "Write automated unit and integration tests using Pytest.",
            "Optimize relational and NoSQL database queries and asynchronous task queues.",
        ],
        "description": (
            "Looking for a Python Developer experienced with FastAPI or Django, REST APIs, PostgreSQL, "
            "and Git. Familiarity with Celery, Redis, Docker, and automated testing is a strong plus."
        ),
    },
    {
        "key": "java_developer",
        "title": "Java Developer",
        "department": "Engineering",
        "required_experience_years": 2.0,
        "required_skills": ["Java", "Spring Boot", "SQL", "REST API", "Microservices", "Git", "Maven"],
        "optional_skills": ["Hibernate", "Kafka", "Docker", "Kubernetes", "PostgreSQL", "JUnit"],
        "education_requirements": ["Bachelor's degree in Computer Science or Software Engineering"],
        "responsibilities": [
            "Architect and maintain enterprise backend applications with Java and Spring Boot.",
            "Design microservices, REST APIs, and relational database schemas.",
            "Ensure high test coverage, code quality, and CI/CD reliability.",
        ],
        "description": (
            "We need a Java Developer proficient in Java, Spring Boot, Microservices, SQL, and REST API "
            "development. Experience with Maven, Kafka, Docker, and JUnit is desirable."
        ),
    },
    {
        "key": "full_stack_developer",
        "title": "Full Stack Developer",
        "department": "Product Engineering",
        "required_experience_years": 2.0,
        "required_skills": ["React", "TypeScript", "Node.js", "Python", "SQL", "REST API", "Git"],
        "optional_skills": ["Next.js", "Tailwind CSS", "FastAPI", "MongoDB", "Docker", "GraphQL"],
        "education_requirements": ["Bachelor's degree in Computer Science or related technical field"],
        "responsibilities": [
            "Build responsive React and TypeScript user interfaces paired with scalable backend APIs.",
            "Design database models, authentication flows, and automated tests across the stack.",
            "Partner with product designers to deliver polished enterprise SaaS workflows.",
        ],
        "description": (
            "Hiring a Full Stack Developer with strong React, TypeScript, Node.js or Python, SQL, and "
            "REST API expertise. Experience with Tailwind CSS, MongoDB, and Docker is preferred."
        ),
    },
    {
        "key": "frontend_developer",
        "title": "Frontend Developer",
        "department": "Product Engineering",
        "required_experience_years": 1.5,
        "required_skills": ["React", "TypeScript", "JavaScript", "HTML", "CSS", "Tailwind CSS", "Git"],
        "optional_skills": ["Next.js", "Framer Motion", "Redux", "Vite", "Jest", "Accessibility"],
        "education_requirements": ["Bachelor's degree in Computer Science, Design, or equivalent"],
        "responsibilities": [
            "Implement accessible, high-performance web applications using React and TypeScript.",
            "Build reusable design system components with Tailwind CSS.",
            "Integrate REST APIs and optimize Core Web Vitals.",
        ],
        "description": (
            "Seeking a Frontend Developer skilled in React, TypeScript, JavaScript, HTML, CSS, and "
            "Tailwind CSS to craft intuitive, responsive enterprise interfaces."
        ),
    },
    {
        "key": "backend_developer",
        "title": "Backend Developer",
        "department": "Platform Engineering",
        "required_experience_years": 2.0,
        "required_skills": ["Python", "Node.js", "SQL", "PostgreSQL", "REST API", "Redis", "Docker"],
        "optional_skills": ["FastAPI", "MongoDB", "Kafka", "Kubernetes", "GraphQL", "CI/CD"],
        "education_requirements": ["Bachelor's degree in Computer Science or Engineering"],
        "responsibilities": [
            "Design resilient APIs, background workers, and distributed data pipelines.",
            "Ensure security, authentication, rate limiting, and database performance.",
            "Maintain observability, structured logging, and automated integration tests.",
        ],
        "description": (
            "Looking for a Backend Developer experienced in Python or Node.js, PostgreSQL, Redis, "
            "Docker, and REST APIs to power high-throughput SaaS services."
        ),
    },
    {
        "key": "data_analyst",
        "title": "Data Analyst",
        "department": "Analytics",
        "required_experience_years": 1.0,
        "required_skills": ["SQL", "Python", "Excel", "Data Visualization", "Pandas", "Statistics"],
        "optional_skills": ["Power BI", "Tableau", "PostgreSQL", "Looker", "NumPy"],
        "education_requirements": ["Bachelor's degree in Data Science, Mathematics, Economics, or CS"],
        "responsibilities": [
            "Query large datasets with SQL and build executive dashboards and KPI reports.",
            "Clean, transform, and analyze operational metrics using Python and Pandas.",
            "Translate quantitative findings into actionable business recommendations.",
        ],
        "description": (
            "Hiring a Data Analyst proficient in SQL, Python, Pandas, Excel, statistics, and "
            "data visualization tools like Power BI or Tableau."
        ),
    },
    {
        "key": "data_scientist",
        "title": "Data Scientist",
        "department": "Data Science",
        "required_experience_years": 2.0,
        "required_skills": ["Python", "Machine Learning", "Statistics", "Scikit-learn", "Pandas", "SQL"],
        "optional_skills": ["PyTorch", "TensorFlow", "NLP", "A/B Testing", "Spark", "R"],
        "education_requirements": ["Bachelor's or Master's in Data Science, Statistics, CS, or Mathematics"],
        "responsibilities": [
            "Formulate predictive models, experiments, and statistical analyses for product teams.",
            "Build reproducible notebooks and production scoring pipelines.",
            "Communicate model limitations, confidence intervals, and business impact clearly.",
        ],
        "description": (
            "Seeking a Data Scientist with strong Python, Machine Learning, Statistics, Scikit-learn, "
            "Pandas, and SQL skills. Experience in A/B testing and NLP is a plus."
        ),
    },
    {
        "key": "devops_engineer",
        "title": "DevOps Engineer",
        "department": "Infrastructure",
        "required_experience_years": 2.0,
        "required_skills": ["Docker", "Kubernetes", "CI/CD", "Linux", "AWS", "Terraform", "Git"],
        "optional_skills": ["GitHub Actions", "Prometheus", "Grafana", "Ansible", "Python", "Nginx"],
        "education_requirements": ["Bachelor's degree in Computer Science, IT, or equivalent experience"],
        "responsibilities": [
            "Automate cloud infrastructure provisioning using Terraform and Infrastructure-as-Code.",
            "Manage Kubernetes clusters, container registries, and zero-downtime CI/CD pipelines.",
            "Implement monitoring, alerting, secret management, and incident response.",
        ],
        "description": (
            "Looking for a DevOps Engineer experienced in Docker, Kubernetes, CI/CD, Linux, AWS, "
            "and Terraform to scale reliable cloud infrastructure."
        ),
    },
    {
        "key": "software_engineer",
        "title": "Software Engineer",
        "department": "Engineering",
        "required_experience_years": 1.5,
        "required_skills": ["Python", "JavaScript", "Data Structures", "Algorithms", "SQL", "Git", "REST API"],
        "optional_skills": ["TypeScript", "React", "Java", "Docker", "Cloud", "Testing"],
        "education_requirements": ["Bachelor's degree in Computer Science or Software Engineering"],
        "responsibilities": [
            "Design, implement, test, and maintain reliable software components.",
            "Participate in architecture reviews, debugging, and code reviews.",
            "Collaborate across engineering teams to ship high-quality features.",
        ],
        "description": (
            "Hiring a Software Engineer with solid foundations in Data Structures, Algorithms, SQL, "
            "Git, REST APIs, and modern languages such as Python or JavaScript."
        ),
    },
]

PREDEFINED_ROLES_BY_KEY = {r["key"]: r for r in PREDEFINED_ROLES}
